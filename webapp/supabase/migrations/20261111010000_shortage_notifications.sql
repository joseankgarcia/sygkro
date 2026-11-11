-- Persistent shortage episodes and per-recipient email outbox. No stock or UI changes.
BEGIN;
CREATE TABLE public.shortage_episodes (
  episode_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  inventory_level_id UUID NOT NULL REFERENCES public.inventory_levels(inventory_level_id) ON DELETE RESTRICT,
  detected_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  resolved_at TIMESTAMPTZ
);
CREATE UNIQUE INDEX shortage_one_open_episode ON public.shortage_episodes(inventory_level_id) WHERE resolved_at IS NULL;
-- No location/tenant assignment model exists: scope is this Supabase project.
-- Resolve verified Auth emails, not the potentially stale app_users email cache.
CREATE VIEW private.shortage_recipients AS
SELECT DISTINCT ON (lower(btrim(u.email))) a.user_id, lower(btrim(u.email)) AS email
FROM public.app_users a JOIN auth.users u ON u.id = a.user_id
WHERE a.is_active AND a.role_code IN ('manager','admin')
  AND u.email_confirmed_at IS NOT NULL AND (u.banned_until IS NULL OR u.banned_until <= now())
  AND u.email ~ '^[^[:space:]<>@]+@[^[:space:]<>@]+\.[^[:space:]<>@]+$'
ORDER BY lower(btrim(u.email)), CASE WHEN a.role_code = 'admin' THEN 0 ELSE 1 END, a.user_id;
REVOKE ALL ON private.shortage_recipients FROM PUBLIC, anon, authenticated;
CREATE TABLE public.shortage_test_batches (
  test_id UUID PRIMARY KEY,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE public.shortage_notifications (
  notification_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  episode_id UUID REFERENCES public.shortage_episodes(episode_id) ON DELETE RESTRICT,
  test_batch_id UUID REFERENCES public.shortage_test_batches(test_id) ON DELETE RESTRICT,
  recipient_user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  recipient_email TEXT NOT NULL CHECK (recipient_email = lower(btrim(recipient_email)) AND recipient_email ~ '^[^[:space:]<>@]+@[^[:space:]<>@]+\.[^[:space:]<>@]+$'),
  UNIQUE (episode_id, recipient_email),
  UNIQUE (test_batch_id, recipient_email),
  kind TEXT NOT NULL DEFAULT 'shortage' CHECK (kind IN ('shortage', 'test')),
  snapshot JSONB NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','processing','accepted','delivered','failed','cancelled','needs_review')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  next_attempt_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  first_attempt_at TIMESTAMPTZ,
  accepted_at TIMESTAMPTZ,
  lease_token UUID,
  lease_until TIMESTAMPTZ,
  send_attempts INTEGER NOT NULL DEFAULT 0,
  request_body TEXT,
  api_host TEXT,
  key_fingerprint TEXT,
  provider_message_id TEXT UNIQUE,
  provider_status TEXT,
  delivery JSONB,
  last_error TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK ((kind = 'shortage' AND episode_id IS NOT NULL AND test_batch_id IS NULL) OR (kind = 'test' AND episode_id IS NULL AND test_batch_id IS NOT NULL))
);
CREATE INDEX shortage_notifications_due ON public.shortage_notifications(next_attempt_at) WHERE status IN ('pending','processing','accepted');
ALTER TABLE public.shortage_episodes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shortage_test_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shortage_notifications ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.shortage_episodes, public.shortage_notifications, public.shortage_test_batches FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.shortage_episodes, public.shortage_notifications, public.shortage_test_batches TO authenticated;
GRANT ALL ON public.shortage_episodes, public.shortage_notifications, public.shortage_test_batches TO service_role;
CREATE POLICY shortage_test_batches_admin_read ON public.shortage_test_batches FOR SELECT TO authenticated USING ((SELECT private.has_permission('iam.manage')));
CREATE POLICY shortage_episodes_admin_read ON public.shortage_episodes FOR SELECT TO authenticated USING ((SELECT private.has_permission('iam.manage')));
CREATE POLICY shortage_notifications_admin_read ON public.shortage_notifications FOR SELECT TO authenticated USING ((SELECT private.has_permission('iam.manage')));

-- Scans COMMITTED trigger-maintained balances, independent of the browser. An
-- episode stays open while stock <= threshold: repeated scans/issues do not spam.
CREATE FUNCTION public.reconcile_shortages() RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE inserted_count INTEGER;
BEGIN
  IF NOT pg_try_advisory_xact_lock(hashtext('sygkro-shortage-reconcile')) THEN RETURN jsonb_build_object('queued',0,'eligible_recipients',(SELECT count(*) FROM private.shortage_recipients)); END IF;
  UPDATE public.shortage_episodes e SET resolved_at = now()
  FROM public.inventory_levels il, public.products p, public.locations l
  WHERE e.inventory_level_id = il.inventory_level_id AND e.resolved_at IS NULL
    AND il.product_id = p.product_id AND il.location_id = l.location_id
    AND (NOT p.is_active OR NOT l.is_active OR il.quantity_on_hand > p.reorder_level);
  UPDATE public.shortage_notifications n SET
    status = CASE WHEN n.first_attempt_at IS NULL THEN 'cancelled' ELSE 'needs_review' END,
    last_error = CASE WHEN n.first_attempt_at IS NULL THEN 'Shortage resolved before sending' ELSE 'Shortage resolved with a previous send outcome unresolved' END,
    updated_at = now()
  FROM public.shortage_episodes e
  WHERE n.episode_id = e.episode_id AND e.resolved_at IS NOT NULL AND n.status = 'pending';
  INSERT INTO public.shortage_episodes(inventory_level_id)
  SELECT il.inventory_level_id FROM public.inventory_levels il
  JOIN public.products p USING (product_id) JOIN public.locations l USING (location_id)
  WHERE p.is_active AND l.is_active AND il.quantity_on_hand <= p.reorder_level
  ON CONFLICT (inventory_level_id) WHERE resolved_at IS NULL DO NOTHING;
  UPDATE public.shortage_notifications n SET
    status = CASE WHEN n.first_attempt_at IS NULL THEN 'cancelled' ELSE 'needs_review' END,
    last_error = 'Recipient no longer eligible', updated_at = now()
  WHERE n.status = 'pending' AND NOT EXISTS
    (SELECT 1 FROM private.shortage_recipients r WHERE r.user_id = n.recipient_user_id AND r.email = n.recipient_email);
  -- Eligibility restored before any attempt: reuse the unsent record/key. Never
  -- requeue a previously attempted/accepted recipient merely because roles change.
  UPDATE public.shortage_notifications n SET status = 'pending', recipient_user_id = r.user_id, next_attempt_at = now(), last_error = NULL, updated_at = now()
  FROM public.shortage_episodes e, private.shortage_recipients r
  WHERE n.episode_id = e.episode_id AND e.resolved_at IS NULL AND n.status = 'cancelled' AND n.first_attempt_at IS NULL
    AND r.email = n.recipient_email;
  INSERT INTO public.shortage_notifications(episode_id, recipient_user_id, recipient_email, snapshot)
  SELECT e.episode_id, r.user_id, r.email, jsonb_build_object(
    'product_id', p.product_id, 'product_name', p.product_name, 'sku', coalesce(p.sku, 'PG-' || lpad(p.item_no::TEXT, 6, '0')),
    'location_id', l.location_id, 'location_name', l.location_name, 'location_code', l.location_code,
    'uom_id', u.uom_id, 'unit', u.code, 'quantity', il.quantity_on_hand,
    'threshold', p.reorder_level, 'reorder_quantity', p.reorder_quantity,
    'detected_at', now(), 'episode_started_at', e.detected_at)
  FROM public.shortage_episodes e JOIN public.inventory_levels il USING (inventory_level_id)
  JOIN public.products p USING (product_id) JOIN public.locations l USING (location_id)
  JOIN public.units_of_measure u USING (uom_id)
  CROSS JOIN private.shortage_recipients r
  WHERE e.resolved_at IS NULL
  ON CONFLICT (episode_id, recipient_email) DO NOTHING;
  GET DIAGNOSTICS inserted_count = ROW_COUNT;
  RETURN jsonb_build_object('queued', inserted_count, 'eligible_recipients', (SELECT count(*) FROM private.shortage_recipients));
END;
$$;

CREATE FUNCTION public.enqueue_shortage_test(p_test_id UUID) RETURNS UUID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE inserted_count INTEGER;
BEGIN
  IF p_test_id IS NULL THEN RAISE EXCEPTION 'A stable test UUID is required'; END IF;
  IF EXISTS (SELECT 1 FROM public.shortage_notifications WHERE notification_id = p_test_id) THEN
    RAISE EXCEPTION 'Test batch UUID conflicts with an existing delivery ID';
  END IF;
  INSERT INTO public.shortage_test_batches(test_id) VALUES (p_test_id) ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS inserted_count = ROW_COUNT;
  -- Snapshot a test batch's audience once. Repeating a test ID never adds sends.
  IF inserted_count = 1 THEN
    INSERT INTO public.shortage_notifications(test_batch_id, recipient_user_id, recipient_email, kind, snapshot)
    SELECT p_test_id, r.user_id, r.email, 'test', jsonb_build_object('kind','test') FROM private.shortage_recipients r;
  END IF;
  RETURN p_test_id;
END;
$$;

CREATE FUNCTION public.shortage_notification_status(p_id UUID) RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE result JSONB;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.shortage_notifications WHERE notification_id = p_id)
    AND NOT EXISTS (SELECT 1 FROM public.shortage_test_batches WHERE test_id = p_id) THEN RETURN NULL; END IF;
  SELECT jsonb_build_object('notification_id', p_id, 'recipient_count', count(*),
    'status', CASE WHEN count(*) = 0 THEN 'no_recipients'
      WHEN count(*) FILTER (WHERE status = 'needs_review') > 0 THEN 'needs_review'
      WHEN count(*) FILTER (WHERE status = 'failed') > 0 THEN 'failed'
      WHEN count(*) FILTER (WHERE status = 'delivered') = count(*) THEN 'delivered'
      WHEN count(*) FILTER (WHERE status = 'cancelled') = count(*) THEN 'cancelled'
      WHEN count(*) FILTER (WHERE status IN ('accepted','delivered','cancelled')) = count(*) THEN 'accepted'
      ELSE 'pending' END,
    'send_attempts', coalesce(sum(send_attempts),0),
    'provider_message_ids', coalesce(jsonb_agg(provider_message_id ORDER BY notification_id) FILTER (WHERE provider_message_id IS NOT NULL),'[]'::JSONB),
    'delivery', jsonb_build_object('delivered_count',count(*) FILTER (WHERE status = 'delivered')),
    'notifications', coalesce(jsonb_agg(jsonb_build_object('notification_id',notification_id,'recipient_user_id',recipient_user_id,
      'status',status,'provider_message_id',provider_message_id,'provider_status',provider_status,'delivery',delivery,'last_error',last_error)
      ORDER BY notification_id),'[]'::JSONB)) INTO result
  FROM public.shortage_notifications WHERE notification_id = p_id OR test_batch_id = p_id;
  RETURN result;
END;
$$;

-- Two-minute leases + SKIP LOCKED allow overlapping cron/manual runs without
-- concurrent sends. Expired sends reuse their original payload/key, never a new key.
CREATE FUNCTION public.claim_shortage_notification(p_only_id UUID DEFAULT NULL)
RETURNS SETOF public.shortage_notifications
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE chosen public.shortage_notifications%ROWTYPE;
BEGIN
  UPDATE public.shortage_notifications SET status = 'needs_review', updated_at = now(),
    last_error = 'Retry safety window exhausted; reconcile with Bird before any further send'
  WHERE provider_message_id IS NULL AND first_attempt_at IS NOT NULL
    AND (first_attempt_at <= now() - interval '2 hours' OR send_attempts >= 6)
    AND (status = 'pending' OR (status = 'processing' AND lease_until < now()));
  UPDATE public.shortage_notifications SET status = 'needs_review', updated_at = now(),
    last_error = 'Delivery remains unconfirmed after 24 hours; inspect the Bird message'
  WHERE provider_message_id IS NOT NULL AND accepted_at <= now() - interval '24 hours'
    AND (status = 'accepted' OR (status = 'processing' AND lease_until < now()));
  SELECT * INTO chosen FROM public.shortage_notifications n
  WHERE (p_only_id IS NULL OR n.notification_id = p_only_id OR n.test_batch_id = p_only_id)
    AND n.next_attempt_at <= now()
    AND (n.status IN ('pending','accepted') OR (n.status = 'processing' AND n.lease_until < now()))
  ORDER BY n.next_attempt_at, n.created_at, n.notification_id LIMIT 1 FOR UPDATE SKIP LOCKED;
  IF NOT FOUND THEN RETURN; END IF;
  RETURN QUERY UPDATE public.shortage_notifications SET status = 'processing', lease_token = gen_random_uuid(),
    lease_until = now() + interval '2 minutes', updated_at = now()
  WHERE notification_id = chosen.notification_id RETURNING *;
END;
$$;

-- Persist the exact raw bytes, endpoint and key fingerprint BEFORE contacting
-- Bird. JSONB reserialization must not alter an idempotent retry's HTTP body.
CREATE FUNCTION public.prepare_shortage_notification(p_id UUID, p_lease UUID, p_body TEXT, p_api_host TEXT, p_key_fingerprint TEXT)
RETURNS SETOF public.shortage_notifications
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE item public.shortage_notifications%ROWTYPE;
BEGIN
  SELECT * INTO item FROM public.shortage_notifications WHERE notification_id = p_id
    AND lease_token = p_lease AND status = 'processing' AND lease_until > now() FOR UPDATE;
  IF NOT FOUND THEN RETURN; END IF;
  -- Revalidate membership and the current verified Auth address immediately
  -- before every POST. Never retarget an uncertain/frozen send to another inbox.
  IF NOT EXISTS (SELECT 1 FROM private.shortage_recipients r WHERE r.user_id = item.recipient_user_id AND r.email = item.recipient_email) THEN
    UPDATE public.shortage_notifications SET status = CASE WHEN first_attempt_at IS NULL THEN 'cancelled' ELSE 'needs_review' END,
      lease_token = NULL, lease_until = NULL, last_error = 'Recipient is no longer an active manager/admin with this verified email', updated_at = now()
    WHERE notification_id = p_id;
    RETURN;
  END IF;
  IF item.episode_id IS NOT NULL AND EXISTS (SELECT 1 FROM public.shortage_episodes e
    JOIN public.inventory_levels il USING (inventory_level_id) JOIN public.products p USING (product_id)
    JOIN public.locations l USING (location_id) WHERE e.episode_id = item.episode_id
      AND (e.resolved_at IS NOT NULL OR NOT p.is_active OR NOT l.is_active OR il.quantity_on_hand > p.reorder_level)) THEN
    UPDATE public.shortage_notifications SET status = CASE WHEN first_attempt_at IS NULL THEN 'cancelled' ELSE 'needs_review' END,
      lease_token = NULL, lease_until = NULL, last_error = 'Shortage resolved before send/retry', updated_at = now() WHERE notification_id = p_id;
    RETURN;
  END IF;
  IF item.first_attempt_at <= now() - interval '2 hours' OR item.send_attempts >= 6 THEN
    UPDATE public.shortage_notifications SET status = 'needs_review', lease_token = NULL, lease_until = NULL,
      last_error = 'Retry safety window exhausted', updated_at = now() WHERE notification_id = p_id;
    RETURN;
  END IF;
  IF item.key_fingerprint IS NOT NULL AND item.key_fingerprint <> p_key_fingerprint THEN
    UPDATE public.shortage_notifications SET status = 'needs_review', lease_token = NULL, lease_until = NULL,
      last_error = 'Bird key changed for an unresolved send; reconcile before retrying', updated_at = now() WHERE notification_id = p_id;
    RETURN;
  END IF;
  IF p_api_host IS NULL OR p_api_host NOT IN ('https://us1.platform.bird.com','https://eu1.platform.bird.com')
    OR p_key_fingerprint IS NULL OR p_key_fingerprint !~ '^[a-f0-9]{64}$' OR p_body IS NULL OR length(p_body) > 50000 THEN
    RAISE EXCEPTION 'Invalid frozen email request';
  END IF;
  IF jsonb_typeof(p_body::JSONB->'to') IS DISTINCT FROM 'array' OR jsonb_array_length(p_body::JSONB->'to') <> 1
    OR p_body::JSONB->'to'->>0 IS DISTINCT FROM item.recipient_email THEN
    RAISE EXCEPTION 'Email must target only the queued eligible recipient';
  END IF;
  RETURN QUERY UPDATE public.shortage_notifications SET request_body = coalesce(request_body, p_body),
    api_host = coalesce(api_host, p_api_host), key_fingerprint = coalesce(key_fingerprint, p_key_fingerprint),
    first_attempt_at = coalesce(first_attempt_at, now()), send_attempts = send_attempts + 1, updated_at = now()
  WHERE notification_id = p_id RETURNING *;
END;
$$;

CREATE FUNCTION public.finish_shortage_notification(p_id UUID, p_lease UUID, p_outcome TEXT,
  p_provider_id TEXT DEFAULT NULL, p_provider_status TEXT DEFAULT NULL, p_delivery JSONB DEFAULT NULL, p_error TEXT DEFAULT NULL)
RETURNS BOOLEAN LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE item public.shortage_notifications%ROWTYPE;
BEGIN
  IF p_outcome NOT IN ('accepted','delivered','failed','retry','needs_review') THEN RAISE EXCEPTION 'Invalid notification outcome'; END IF;
  SELECT * INTO item FROM public.shortage_notifications WHERE notification_id = p_id AND lease_token = p_lease AND status = 'processing' FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;
  IF p_outcome IN ('accepted','delivered') AND coalesce(p_provider_id, item.provider_message_id) IS NULL THEN RAISE EXCEPTION 'Provider message ID is required'; END IF;
  UPDATE public.shortage_notifications SET
    status = CASE WHEN p_outcome = 'retry' THEN CASE WHEN item.provider_message_id IS NULL THEN 'pending' ELSE 'accepted' END ELSE p_outcome END,
    provider_message_id = coalesce(item.provider_message_id, p_provider_id), provider_status = coalesce(p_provider_status, item.provider_status),
    delivery = coalesce(p_delivery, item.delivery),
    accepted_at = CASE WHEN p_outcome IN ('accepted','delivered') THEN coalesce(item.accepted_at, now()) ELSE item.accepted_at END,
    next_attempt_at = now() + CASE WHEN item.provider_message_id IS NOT NULL OR p_outcome = 'accepted' THEN interval '2 minutes'
      ELSE make_interval(secs => least(1800, 30 * power(2, least(item.send_attempts, 6)))::INTEGER) END,
    lease_token = NULL, lease_until = NULL, last_error = left(p_error, 1000), updated_at = now()
  WHERE notification_id = p_id;
  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.reconcile_shortages(), public.enqueue_shortage_test(UUID), public.shortage_notification_status(UUID),
  public.claim_shortage_notification(UUID), public.prepare_shortage_notification(UUID,UUID,TEXT,TEXT,TEXT),
  public.finish_shortage_notification(UUID,UUID,TEXT,TEXT,TEXT,JSONB,TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reconcile_shortages(), public.enqueue_shortage_test(UUID), public.shortage_notification_status(UUID),
  public.claim_shortage_notification(UUID), public.prepare_shortage_notification(UUID,UUID,TEXT,TEXT,TEXT),
  public.finish_shortage_notification(UUID,UUID,TEXT,TEXT,TEXT,JSONB,TEXT) TO service_role;
NOTIFY pgrst, 'reload schema';
COMMIT;

ORDER BY lower(btrim(u.email)), CASE WHEN a.role_code = 'admin' THEN 0 ELSE 1 END, a.user_id;
REVOKE ALL ON private.shortage_recipients FROM PUBLIC, anon, authenticated;
CREATE TABLE public.shortage_test_batches (
  test_id UUID PRIMARY KEY,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE public.shortage_notifications (
  notification_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  episode_id UUID UNIQUE REFERENCES public.shortage_episodes(episode_id) ON DELETE RESTRICT,
  kind TEXT NOT NULL DEFAULT 'shortage' CHECK (kind IN ('shortage', 'test')),
  snapshot JSONB NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','processing','accepted','delivered','failed','cancelled','needs_review')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  next_attempt_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  first_attempt_at TIMESTAMPTZ,
  accepted_at TIMESTAMPTZ,
  lease_token UUID,
  lease_until TIMESTAMPTZ,
  send_attempts INTEGER NOT NULL DEFAULT 0,
  request_body TEXT,
  api_host TEXT,
  key_fingerprint TEXT,
  provider_message_id TEXT UNIQUE,
  provider_status TEXT,
  delivery JSONB,
  last_error TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK ((kind = 'shortage' AND episode_id IS NOT NULL) OR (kind = 'test' AND episode_id IS NULL))
);
CREATE INDEX shortage_notifications_due ON public.shortage_notifications(next_attempt_at) WHERE status IN ('pending','processing','accepted');
ALTER TABLE public.shortage_episodes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shortage_notifications ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.shortage_episodes, public.shortage_notifications, public.shortage_test_batches FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.shortage_episodes, public.shortage_notifications, public.shortage_test_batches TO authenticated;
GRANT ALL ON public.shortage_episodes, public.shortage_notifications, public.shortage_test_batches TO service_role;
CREATE POLICY shortage_episodes_admin_read ON public.shortage_episodes FOR SELECT TO authenticated USING ((SELECT private.has_permission('iam.manage')));
CREATE POLICY shortage_notifications_admin_read ON public.shortage_notifications FOR SELECT TO authenticated USING ((SELECT private.has_permission('iam.manage')));

-- Scans COMMITTED trigger-maintained balances, independent of the browser. An
-- episode stays open while stock <= threshold: repeated scans/issues do not spam.
CREATE FUNCTION public.reconcile_shortages() RETURNS INTEGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE inserted_count INTEGER;
BEGIN
  IF NOT pg_try_advisory_xact_lock(hashtext('sygkro-shortage-reconcile')) THEN RETURN 0; END IF;
  UPDATE public.shortage_episodes e SET resolved_at = now()
  FROM public.inventory_levels il, public.products p, public.locations l
  WHERE e.inventory_level_id = il.inventory_level_id AND e.resolved_at IS NULL
    AND il.product_id = p.product_id AND il.location_id = l.location_id
    AND (NOT p.is_active OR NOT l.is_active OR il.quantity_on_hand > p.reorder_level);
  UPDATE public.shortage_notifications n SET
    status = CASE WHEN n.first_attempt_at IS NULL THEN 'cancelled' ELSE 'needs_review' END,
    last_error = CASE WHEN n.first_attempt_at IS NULL THEN 'Shortage resolved before sending' ELSE 'Shortage resolved with a previous send outcome unresolved' END,
    updated_at = now()
  FROM public.shortage_episodes e
  WHERE n.episode_id = e.episode_id AND e.resolved_at IS NOT NULL AND n.status = 'pending';
  INSERT INTO public.shortage_episodes(inventory_level_id)
  SELECT il.inventory_level_id FROM public.inventory_levels il
  JOIN public.products p USING (product_id) JOIN public.locations l USING (location_id)
  WHERE p.is_active AND l.is_active AND il.quantity_on_hand <= p.reorder_level
  ON CONFLICT (inventory_level_id) WHERE resolved_at IS NULL DO NOTHING;
  INSERT INTO public.shortage_notifications(episode_id, snapshot)
  SELECT e.episode_id, jsonb_build_object(
    'product_id', p.product_id, 'product_name', p.product_name, 'sku', coalesce(p.sku, 'PG-' || lpad(p.item_no::TEXT, 6, '0')),
    'location_id', l.location_id, 'location_name', l.location_name, 'location_code', l.location_code,
    'uom_id', u.uom_id, 'unit', u.code, 'quantity', il.quantity_on_hand,
    'threshold', p.reorder_level, 'reorder_quantity', p.reorder_quantity, 'detected_at', e.detected_at)
  FROM public.shortage_episodes e JOIN public.inventory_levels il USING (inventory_level_id)
  JOIN public.products p USING (product_id) JOIN public.locations l USING (location_id)
  JOIN public.units_of_measure u USING (uom_id)
  WHERE e.resolved_at IS NULL
  ON CONFLICT (episode_id) DO NOTHING;
  GET DIAGNOSTICS inserted_count = ROW_COUNT;
  RETURN inserted_count;
END;
$$;

CREATE FUNCTION public.enqueue_shortage_test(p_test_id UUID) RETURNS UUID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF p_test_id IS NULL THEN RAISE EXCEPTION 'A stable test UUID is required'; END IF;
  INSERT INTO public.shortage_notifications(notification_id, kind, snapshot)
  VALUES (p_test_id, 'test', jsonb_build_object('kind','test')) ON CONFLICT (notification_id) DO NOTHING;
  IF NOT EXISTS (SELECT 1 FROM public.shortage_notifications WHERE notification_id = p_test_id AND kind = 'test') THEN
    RAISE EXCEPTION 'Test UUID conflicts with an existing shortage notification';
  END IF;
  RETURN p_test_id;
END;
$$;

-- Two-minute leases + SKIP LOCKED allow overlapping cron/manual runs without
-- concurrent sends. Expired sends reuse their original payload/key, never a new key.
CREATE FUNCTION public.claim_shortage_notification(p_only_id UUID DEFAULT NULL)
RETURNS SETOF public.shortage_notifications
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE chosen public.shortage_notifications%ROWTYPE;
BEGIN
  UPDATE public.shortage_notifications SET status = 'needs_review', updated_at = now(),
    last_error = 'Retry safety window exhausted; reconcile with Bird before any further send'
  WHERE provider_message_id IS NULL AND first_attempt_at IS NOT NULL
    AND (first_attempt_at <= now() - interval '2 hours' OR send_attempts >= 6)
    AND (status = 'pending' OR (status = 'processing' AND lease_until < now()));
  UPDATE public.shortage_notifications SET status = 'needs_review', updated_at = now(),
    last_error = 'Delivery remains unconfirmed after 24 hours; inspect the Bird message'
  WHERE provider_message_id IS NOT NULL AND accepted_at <= now() - interval '24 hours'
    AND (status = 'accepted' OR (status = 'processing' AND lease_until < now()));
  SELECT * INTO chosen FROM public.shortage_notifications n
  WHERE (p_only_id IS NULL OR n.notification_id = p_only_id)
    AND n.next_attempt_at <= now()
    AND (n.status IN ('pending','accepted') OR (n.status = 'processing' AND n.lease_until < now()))
  ORDER BY n.next_attempt_at, n.created_at, n.notification_id LIMIT 1 FOR UPDATE SKIP LOCKED;
  IF NOT FOUND THEN RETURN; END IF;
  RETURN QUERY UPDATE public.shortage_notifications SET status = 'processing', lease_token = gen_random_uuid(),
    lease_until = now() + interval '2 minutes', updated_at = now()
  WHERE notification_id = chosen.notification_id RETURNING *;
END;
$$;

-- Persist the exact raw bytes, endpoint and key fingerprint BEFORE contacting
-- Bird. JSONB reserialization must not alter an idempotent retry's HTTP body.
CREATE FUNCTION public.prepare_shortage_notification(p_id UUID, p_lease UUID, p_body TEXT, p_api_host TEXT, p_key_fingerprint TEXT)
RETURNS SETOF public.shortage_notifications
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE item public.shortage_notifications%ROWTYPE;
BEGIN
  SELECT * INTO item FROM public.shortage_notifications WHERE notification_id = p_id
    AND lease_token = p_lease AND status = 'processing' AND lease_until > now() FOR UPDATE;
  IF NOT FOUND THEN RETURN; END IF;
  IF item.episode_id IS NOT NULL AND EXISTS (SELECT 1 FROM public.shortage_episodes e
    JOIN public.inventory_levels il USING (inventory_level_id) JOIN public.products p USING (product_id)
    JOIN public.locations l USING (location_id) WHERE e.episode_id = item.episode_id
      AND (e.resolved_at IS NOT NULL OR NOT p.is_active OR NOT l.is_active OR il.quantity_on_hand > p.reorder_level)) THEN
    UPDATE public.shortage_notifications SET status = CASE WHEN first_attempt_at IS NULL THEN 'cancelled' ELSE 'needs_review' END,
      lease_token = NULL, lease_until = NULL, last_error = 'Shortage resolved before send/retry', updated_at = now() WHERE notification_id = p_id;
    RETURN;
  END IF;
  IF item.first_attempt_at <= now() - interval '2 hours' OR item.send_attempts >= 6 THEN
    UPDATE public.shortage_notifications SET status = 'needs_review', lease_token = NULL, lease_until = NULL,
      last_error = 'Retry safety window exhausted', updated_at = now() WHERE notification_id = p_id;
    RETURN;
  END IF;
  IF item.key_fingerprint IS NOT NULL AND item.key_fingerprint <> p_key_fingerprint THEN
    UPDATE public.shortage_notifications SET status = 'needs_review', lease_token = NULL, lease_until = NULL,
      last_error = 'Bird key changed for an unresolved send; reconcile before retrying', updated_at = now() WHERE notification_id = p_id;
    RETURN;
  END IF;
  IF p_api_host IS NULL OR p_api_host NOT IN ('https://us1.platform.bird.com','https://eu1.platform.bird.com')
    OR p_key_fingerprint IS NULL OR p_key_fingerprint !~ '^[a-f0-9]{64}$' OR p_body IS NULL OR length(p_body) > 50000 THEN
    RAISE EXCEPTION 'Invalid frozen email request';
  END IF;
  PERFORM p_body::JSONB;
  RETURN QUERY UPDATE public.shortage_notifications SET request_body = coalesce(request_body, p_body),
    api_host = coalesce(api_host, p_api_host), key_fingerprint = coalesce(key_fingerprint, p_key_fingerprint),
    first_attempt_at = coalesce(first_attempt_at, now()), send_attempts = send_attempts + 1, updated_at = now()
  WHERE notification_id = p_id RETURNING *;
END;
$$;

CREATE FUNCTION public.finish_shortage_notification(p_id UUID, p_lease UUID, p_outcome TEXT,
  p_provider_id TEXT DEFAULT NULL, p_provider_status TEXT DEFAULT NULL, p_delivery JSONB DEFAULT NULL, p_error TEXT DEFAULT NULL)
RETURNS BOOLEAN LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE item public.shortage_notifications%ROWTYPE;
BEGIN
  IF p_outcome NOT IN ('accepted','delivered','failed','retry','needs_review') THEN RAISE EXCEPTION 'Invalid notification outcome'; END IF;
  SELECT * INTO item FROM public.shortage_notifications WHERE notification_id = p_id AND lease_token = p_lease AND status = 'processing' FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;
  IF p_outcome IN ('accepted','delivered') AND coalesce(p_provider_id, item.provider_message_id) IS NULL THEN RAISE EXCEPTION 'Provider message ID is required'; END IF;
  UPDATE public.shortage_notifications SET
    status = CASE WHEN p_outcome = 'retry' THEN CASE WHEN item.provider_message_id IS NULL THEN 'pending' ELSE 'accepted' END ELSE p_outcome END,
    provider_message_id = coalesce(item.provider_message_id, p_provider_id), provider_status = coalesce(p_provider_status, item.provider_status),
    delivery = coalesce(p_delivery, item.delivery),
    accepted_at = CASE WHEN p_outcome IN ('accepted','delivered') THEN coalesce(item.accepted_at, now()) ELSE item.accepted_at END,
    next_attempt_at = now() + CASE WHEN item.provider_message_id IS NOT NULL OR p_outcome = 'accepted' THEN interval '2 minutes'
      ELSE make_interval(secs => least(1800, 30 * power(2, least(item.send_attempts, 6)))::INTEGER) END,
    lease_token = NULL, lease_until = NULL, last_error = left(p_error, 1000), updated_at = now()
  WHERE notification_id = p_id;
  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.reconcile_shortages(), public.enqueue_shortage_test(UUID), public.shortage_notification_status(UUID),
  public.claim_shortage_notification(UUID), public.prepare_shortage_notification(UUID,UUID,TEXT,TEXT,TEXT),
  public.finish_shortage_notification(UUID,UUID,TEXT,TEXT,TEXT,JSONB,TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reconcile_shortages(), public.enqueue_shortage_test(UUID), public.shortage_notification_status(UUID),
  public.claim_shortage_notification(UUID), public.prepare_shortage_notification(UUID,UUID,TEXT,TEXT,TEXT),
  public.finish_shortage_notification(UUID,UUID,TEXT,TEXT,TEXT,JSONB,TEXT) TO service_role;
NOTIFY pgrst, 'reload schema';
COMMIT;
),
  UNIQUE (episode_id, recipient_email),
  UNIQUE (test_batch_id, recipient_email),
  kind TEXT NOT NULL DEFAULT 'shortage' CHECK (kind IN ('shortage', 'test')),
  snapshot JSONB NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','processing','accepted','delivered','failed','cancelled','needs_review')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  next_attempt_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  first_attempt_at TIMESTAMPTZ,
  accepted_at TIMESTAMPTZ,
  lease_token UUID,
  lease_until TIMESTAMPTZ,
  send_attempts INTEGER NOT NULL DEFAULT 0,
  request_body TEXT,
  api_host TEXT,
  key_fingerprint TEXT,
  provider_message_id TEXT UNIQUE,
  provider_status TEXT,
  delivery JSONB,
  last_error TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK ((kind = 'shortage' AND episode_id IS NOT NULL) OR (kind = 'test' AND episode_id IS NULL))
);
CREATE INDEX shortage_notifications_due ON public.shortage_notifications(next_attempt_at) WHERE status IN ('pending','processing','accepted');
ALTER TABLE public.shortage_episodes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shortage_notifications ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.shortage_episodes, public.shortage_notifications, public.shortage_test_batches FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.shortage_episodes, public.shortage_notifications, public.shortage_test_batches TO authenticated;
GRANT ALL ON public.shortage_episodes, public.shortage_notifications, public.shortage_test_batches TO service_role;
CREATE POLICY shortage_episodes_admin_read ON public.shortage_episodes FOR SELECT TO authenticated USING ((SELECT private.has_permission('iam.manage')));
CREATE POLICY shortage_notifications_admin_read ON public.shortage_notifications FOR SELECT TO authenticated USING ((SELECT private.has_permission('iam.manage')));

-- Scans COMMITTED trigger-maintained balances, independent of the browser. An
-- episode stays open while stock <= threshold: repeated scans/issues do not spam.
CREATE FUNCTION public.reconcile_shortages() RETURNS INTEGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE inserted_count INTEGER;
BEGIN
  IF NOT pg_try_advisory_xact_lock(hashtext('sygkro-shortage-reconcile')) THEN RETURN 0; END IF;
  UPDATE public.shortage_episodes e SET resolved_at = now()
  FROM public.inventory_levels il, public.products p, public.locations l
  WHERE e.inventory_level_id = il.inventory_level_id AND e.resolved_at IS NULL
    AND il.product_id = p.product_id AND il.location_id = l.location_id
    AND (NOT p.is_active OR NOT l.is_active OR il.quantity_on_hand > p.reorder_level);
  UPDATE public.shortage_notifications n SET
    status = CASE WHEN n.first_attempt_at IS NULL THEN 'cancelled' ELSE 'needs_review' END,
    last_error = CASE WHEN n.first_attempt_at IS NULL THEN 'Shortage resolved before sending' ELSE 'Shortage resolved with a previous send outcome unresolved' END,
    updated_at = now()
  FROM public.shortage_episodes e
  WHERE n.episode_id = e.episode_id AND e.resolved_at IS NOT NULL AND n.status = 'pending';
  INSERT INTO public.shortage_episodes(inventory_level_id)
  SELECT il.inventory_level_id FROM public.inventory_levels il
  JOIN public.products p USING (product_id) JOIN public.locations l USING (location_id)
  WHERE p.is_active AND l.is_active AND il.quantity_on_hand <= p.reorder_level
  ON CONFLICT (inventory_level_id) WHERE resolved_at IS NULL DO NOTHING;
  INSERT INTO public.shortage_notifications(episode_id, snapshot)
  SELECT e.episode_id, jsonb_build_object(
    'product_id', p.product_id, 'product_name', p.product_name, 'sku', coalesce(p.sku, 'PG-' || lpad(p.item_no::TEXT, 6, '0')),
    'location_id', l.location_id, 'location_name', l.location_name, 'location_code', l.location_code,
    'uom_id', u.uom_id, 'unit', u.code, 'quantity', il.quantity_on_hand,
    'threshold', p.reorder_level, 'reorder_quantity', p.reorder_quantity, 'detected_at', e.detected_at)
  FROM public.shortage_episodes e JOIN public.inventory_levels il USING (inventory_level_id)
  JOIN public.products p USING (product_id) JOIN public.locations l USING (location_id)
  JOIN public.units_of_measure u USING (uom_id)
  WHERE e.resolved_at IS NULL
  ON CONFLICT (episode_id) DO NOTHING;
  GET DIAGNOSTICS inserted_count = ROW_COUNT;
  RETURN inserted_count;
END;
$$;

CREATE FUNCTION public.enqueue_shortage_test(p_test_id UUID) RETURNS UUID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF p_test_id IS NULL THEN RAISE EXCEPTION 'A stable test UUID is required'; END IF;
  INSERT INTO public.shortage_notifications(notification_id, kind, snapshot)
  VALUES (p_test_id, 'test', jsonb_build_object('kind','test')) ON CONFLICT (notification_id) DO NOTHING;
  IF NOT EXISTS (SELECT 1 FROM public.shortage_notifications WHERE notification_id = p_test_id AND kind = 'test') THEN
    RAISE EXCEPTION 'Test UUID conflicts with an existing shortage notification';
  END IF;
  RETURN p_test_id;
END;
$$;

-- Two-minute leases + SKIP LOCKED allow overlapping cron/manual runs without
-- concurrent sends. Expired sends reuse their original payload/key, never a new key.
CREATE FUNCTION public.claim_shortage_notification(p_only_id UUID DEFAULT NULL)
RETURNS SETOF public.shortage_notifications
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE chosen public.shortage_notifications%ROWTYPE;
BEGIN
  UPDATE public.shortage_notifications SET status = 'needs_review', updated_at = now(),
    last_error = 'Retry safety window exhausted; reconcile with Bird before any further send'
  WHERE provider_message_id IS NULL AND first_attempt_at IS NOT NULL
    AND (first_attempt_at <= now() - interval '2 hours' OR send_attempts >= 6)
    AND (status = 'pending' OR (status = 'processing' AND lease_until < now()));
  UPDATE public.shortage_notifications SET status = 'needs_review', updated_at = now(),
    last_error = 'Delivery remains unconfirmed after 24 hours; inspect the Bird message'
  WHERE provider_message_id IS NOT NULL AND accepted_at <= now() - interval '24 hours'
    AND (status = 'accepted' OR (status = 'processing' AND lease_until < now()));
  SELECT * INTO chosen FROM public.shortage_notifications n
  WHERE (p_only_id IS NULL OR n.notification_id = p_only_id)
    AND n.next_attempt_at <= now()
    AND (n.status IN ('pending','accepted') OR (n.status = 'processing' AND n.lease_until < now()))
  ORDER BY n.next_attempt_at, n.created_at, n.notification_id LIMIT 1 FOR UPDATE SKIP LOCKED;
  IF NOT FOUND THEN RETURN; END IF;
  RETURN QUERY UPDATE public.shortage_notifications SET status = 'processing', lease_token = gen_random_uuid(),
    lease_until = now() + interval '2 minutes', updated_at = now()
  WHERE notification_id = chosen.notification_id RETURNING *;
END;
$$;

-- Persist the exact raw bytes, endpoint and key fingerprint BEFORE contacting
-- Bird. JSONB reserialization must not alter an idempotent retry's HTTP body.
CREATE FUNCTION public.prepare_shortage_notification(p_id UUID, p_lease UUID, p_body TEXT, p_api_host TEXT, p_key_fingerprint TEXT)
RETURNS SETOF public.shortage_notifications
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE item public.shortage_notifications%ROWTYPE;
BEGIN
  SELECT * INTO item FROM public.shortage_notifications WHERE notification_id = p_id
    AND lease_token = p_lease AND status = 'processing' AND lease_until > now() FOR UPDATE;
  IF NOT FOUND THEN RETURN; END IF;
  IF item.episode_id IS NOT NULL AND EXISTS (SELECT 1 FROM public.shortage_episodes e
    JOIN public.inventory_levels il USING (inventory_level_id) JOIN public.products p USING (product_id)
    JOIN public.locations l USING (location_id) WHERE e.episode_id = item.episode_id
      AND (e.resolved_at IS NOT NULL OR NOT p.is_active OR NOT l.is_active OR il.quantity_on_hand > p.reorder_level)) THEN
    UPDATE public.shortage_notifications SET status = CASE WHEN first_attempt_at IS NULL THEN 'cancelled' ELSE 'needs_review' END,
      lease_token = NULL, lease_until = NULL, last_error = 'Shortage resolved before send/retry', updated_at = now() WHERE notification_id = p_id;
    RETURN;
  END IF;
  IF item.first_attempt_at <= now() - interval '2 hours' OR item.send_attempts >= 6 THEN
    UPDATE public.shortage_notifications SET status = 'needs_review', lease_token = NULL, lease_until = NULL,
      last_error = 'Retry safety window exhausted', updated_at = now() WHERE notification_id = p_id;
    RETURN;
  END IF;
  IF item.key_fingerprint IS NOT NULL AND item.key_fingerprint <> p_key_fingerprint THEN
    UPDATE public.shortage_notifications SET status = 'needs_review', lease_token = NULL, lease_until = NULL,
      last_error = 'Bird key changed for an unresolved send; reconcile before retrying', updated_at = now() WHERE notification_id = p_id;
    RETURN;
  END IF;
  IF p_api_host IS NULL OR p_api_host NOT IN ('https://us1.platform.bird.com','https://eu1.platform.bird.com')
    OR p_key_fingerprint IS NULL OR p_key_fingerprint !~ '^[a-f0-9]{64}$' OR p_body IS NULL OR length(p_body) > 50000 THEN
    RAISE EXCEPTION 'Invalid frozen email request';
  END IF;
  PERFORM p_body::JSONB;
  RETURN QUERY UPDATE public.shortage_notifications SET request_body = coalesce(request_body, p_body),
    api_host = coalesce(api_host, p_api_host), key_fingerprint = coalesce(key_fingerprint, p_key_fingerprint),
    first_attempt_at = coalesce(first_attempt_at, now()), send_attempts = send_attempts + 1, updated_at = now()
  WHERE notification_id = p_id RETURNING *;
END;
$$;

CREATE FUNCTION public.finish_shortage_notification(p_id UUID, p_lease UUID, p_outcome TEXT,
  p_provider_id TEXT DEFAULT NULL, p_provider_status TEXT DEFAULT NULL, p_delivery JSONB DEFAULT NULL, p_error TEXT DEFAULT NULL)
RETURNS BOOLEAN LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE item public.shortage_notifications%ROWTYPE;
BEGIN
  IF p_outcome NOT IN ('accepted','delivered','failed','retry','needs_review') THEN RAISE EXCEPTION 'Invalid notification outcome'; END IF;
  SELECT * INTO item FROM public.shortage_notifications WHERE notification_id = p_id AND lease_token = p_lease AND status = 'processing' FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;
  IF p_outcome IN ('accepted','delivered') AND coalesce(p_provider_id, item.provider_message_id) IS NULL THEN RAISE EXCEPTION 'Provider message ID is required'; END IF;
  UPDATE public.shortage_notifications SET
    status = CASE WHEN p_outcome = 'retry' THEN CASE WHEN item.provider_message_id IS NULL THEN 'pending' ELSE 'accepted' END ELSE p_outcome END,
    provider_message_id = coalesce(item.provider_message_id, p_provider_id), provider_status = coalesce(p_provider_status, item.provider_status),
    delivery = coalesce(p_delivery, item.delivery),
    accepted_at = CASE WHEN p_outcome IN ('accepted','delivered') THEN coalesce(item.accepted_at, now()) ELSE item.accepted_at END,
    next_attempt_at = now() + CASE WHEN item.provider_message_id IS NOT NULL OR p_outcome = 'accepted' THEN interval '2 minutes'
      ELSE make_interval(secs => least(1800, 30 * power(2, least(item.send_attempts, 6)))::INTEGER) END,
    lease_token = NULL, lease_until = NULL, last_error = left(p_error, 1000), updated_at = now()
  WHERE notification_id = p_id;
  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.reconcile_shortages(), public.enqueue_shortage_test(UUID), public.shortage_notification_status(UUID),
  public.claim_shortage_notification(UUID), public.prepare_shortage_notification(UUID,UUID,TEXT,TEXT,TEXT),
  public.finish_shortage_notification(UUID,UUID,TEXT,TEXT,TEXT,JSONB,TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reconcile_shortages(), public.enqueue_shortage_test(UUID), public.shortage_notification_status(UUID),
  public.claim_shortage_notification(UUID), public.prepare_shortage_notification(UUID,UUID,TEXT,TEXT,TEXT),
  public.finish_shortage_notification(UUID,UUID,TEXT,TEXT,TEXT,JSONB,TEXT) TO service_role;
NOTIFY pgrst, 'reload schema';
COMMIT;

ORDER BY lower(btrim(u.email)), CASE WHEN a.role_code = 'admin' THEN 0 ELSE 1 END, a.user_id;
REVOKE ALL ON private.shortage_recipients FROM PUBLIC, anon, authenticated;
CREATE TABLE public.shortage_test_batches (
  test_id UUID PRIMARY KEY,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE public.shortage_notifications (
  notification_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  episode_id UUID UNIQUE REFERENCES public.shortage_episodes(episode_id) ON DELETE RESTRICT,
  kind TEXT NOT NULL DEFAULT 'shortage' CHECK (kind IN ('shortage', 'test')),
  snapshot JSONB NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','processing','accepted','delivered','failed','cancelled','needs_review')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  next_attempt_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  first_attempt_at TIMESTAMPTZ,
  accepted_at TIMESTAMPTZ,
  lease_token UUID,
  lease_until TIMESTAMPTZ,
  send_attempts INTEGER NOT NULL DEFAULT 0,
  request_body TEXT,
  api_host TEXT,
  key_fingerprint TEXT,
  provider_message_id TEXT UNIQUE,
  provider_status TEXT,
  delivery JSONB,
  last_error TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK ((kind = 'shortage' AND episode_id IS NOT NULL) OR (kind = 'test' AND episode_id IS NULL))
);
CREATE INDEX shortage_notifications_due ON public.shortage_notifications(next_attempt_at) WHERE status IN ('pending','processing','accepted');
ALTER TABLE public.shortage_episodes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shortage_notifications ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.shortage_episodes, public.shortage_notifications, public.shortage_test_batches FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.shortage_episodes, public.shortage_notifications, public.shortage_test_batches TO authenticated;
GRANT ALL ON public.shortage_episodes, public.shortage_notifications, public.shortage_test_batches TO service_role;
CREATE POLICY shortage_episodes_admin_read ON public.shortage_episodes FOR SELECT TO authenticated USING ((SELECT private.has_permission('iam.manage')));
CREATE POLICY shortage_notifications_admin_read ON public.shortage_notifications FOR SELECT TO authenticated USING ((SELECT private.has_permission('iam.manage')));

-- Scans COMMITTED trigger-maintained balances, independent of the browser. An
-- episode stays open while stock <= threshold: repeated scans/issues do not spam.
CREATE FUNCTION public.reconcile_shortages() RETURNS INTEGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE inserted_count INTEGER;
BEGIN
  IF NOT pg_try_advisory_xact_lock(hashtext('sygkro-shortage-reconcile')) THEN RETURN 0; END IF;
  UPDATE public.shortage_episodes e SET resolved_at = now()
  FROM public.inventory_levels il, public.products p, public.locations l
  WHERE e.inventory_level_id = il.inventory_level_id AND e.resolved_at IS NULL
    AND il.product_id = p.product_id AND il.location_id = l.location_id
    AND (NOT p.is_active OR NOT l.is_active OR il.quantity_on_hand > p.reorder_level);
  UPDATE public.shortage_notifications n SET
    status = CASE WHEN n.first_attempt_at IS NULL THEN 'cancelled' ELSE 'needs_review' END,
    last_error = CASE WHEN n.first_attempt_at IS NULL THEN 'Shortage resolved before sending' ELSE 'Shortage resolved with a previous send outcome unresolved' END,
    updated_at = now()
  FROM public.shortage_episodes e
  WHERE n.episode_id = e.episode_id AND e.resolved_at IS NOT NULL AND n.status = 'pending';
  INSERT INTO public.shortage_episodes(inventory_level_id)
  SELECT il.inventory_level_id FROM public.inventory_levels il
  JOIN public.products p USING (product_id) JOIN public.locations l USING (location_id)
  WHERE p.is_active AND l.is_active AND il.quantity_on_hand <= p.reorder_level
  ON CONFLICT (inventory_level_id) WHERE resolved_at IS NULL DO NOTHING;
  INSERT INTO public.shortage_notifications(episode_id, snapshot)
  SELECT e.episode_id, jsonb_build_object(
    'product_id', p.product_id, 'product_name', p.product_name, 'sku', coalesce(p.sku, 'PG-' || lpad(p.item_no::TEXT, 6, '0')),
    'location_id', l.location_id, 'location_name', l.location_name, 'location_code', l.location_code,
    'uom_id', u.uom_id, 'unit', u.code, 'quantity', il.quantity_on_hand,
    'threshold', p.reorder_level, 'reorder_quantity', p.reorder_quantity, 'detected_at', e.detected_at)
  FROM public.shortage_episodes e JOIN public.inventory_levels il USING (inventory_level_id)
  JOIN public.products p USING (product_id) JOIN public.locations l USING (location_id)
  JOIN public.units_of_measure u USING (uom_id)
  WHERE e.resolved_at IS NULL
  ON CONFLICT (episode_id) DO NOTHING;
  GET DIAGNOSTICS inserted_count = ROW_COUNT;
  RETURN inserted_count;
END;
$$;

CREATE FUNCTION public.enqueue_shortage_test(p_test_id UUID) RETURNS UUID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF p_test_id IS NULL THEN RAISE EXCEPTION 'A stable test UUID is required'; END IF;
  INSERT INTO public.shortage_notifications(notification_id, kind, snapshot)
  VALUES (p_test_id, 'test', jsonb_build_object('kind','test')) ON CONFLICT (notification_id) DO NOTHING;
  IF NOT EXISTS (SELECT 1 FROM public.shortage_notifications WHERE notification_id = p_test_id AND kind = 'test') THEN
    RAISE EXCEPTION 'Test UUID conflicts with an existing shortage notification';
  END IF;
  RETURN p_test_id;
END;
$$;

-- Two-minute leases + SKIP LOCKED allow overlapping cron/manual runs without
-- concurrent sends. Expired sends reuse their original payload/key, never a new key.
CREATE FUNCTION public.claim_shortage_notification(p_only_id UUID DEFAULT NULL)
RETURNS SETOF public.shortage_notifications
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE chosen public.shortage_notifications%ROWTYPE;
BEGIN
  UPDATE public.shortage_notifications SET status = 'needs_review', updated_at = now(),
    last_error = 'Retry safety window exhausted; reconcile with Bird before any further send'
  WHERE provider_message_id IS NULL AND first_attempt_at IS NOT NULL
    AND (first_attempt_at <= now() - interval '2 hours' OR send_attempts >= 6)
    AND (status = 'pending' OR (status = 'processing' AND lease_until < now()));
  UPDATE public.shortage_notifications SET status = 'needs_review', updated_at = now(),
    last_error = 'Delivery remains unconfirmed after 24 hours; inspect the Bird message'
  WHERE provider_message_id IS NOT NULL AND accepted_at <= now() - interval '24 hours'
    AND (status = 'accepted' OR (status = 'processing' AND lease_until < now()));
  SELECT * INTO chosen FROM public.shortage_notifications n
  WHERE (p_only_id IS NULL OR n.notification_id = p_only_id)
    AND n.next_attempt_at <= now()
    AND (n.status IN ('pending','accepted') OR (n.status = 'processing' AND n.lease_until < now()))
  ORDER BY n.next_attempt_at, n.created_at, n.notification_id LIMIT 1 FOR UPDATE SKIP LOCKED;
  IF NOT FOUND THEN RETURN; END IF;
  RETURN QUERY UPDATE public.shortage_notifications SET status = 'processing', lease_token = gen_random_uuid(),
    lease_until = now() + interval '2 minutes', updated_at = now()
  WHERE notification_id = chosen.notification_id RETURNING *;
END;
$$;

-- Persist the exact raw bytes, endpoint and key fingerprint BEFORE contacting
-- Bird. JSONB reserialization must not alter an idempotent retry's HTTP body.
CREATE FUNCTION public.prepare_shortage_notification(p_id UUID, p_lease UUID, p_body TEXT, p_api_host TEXT, p_key_fingerprint TEXT)
RETURNS SETOF public.shortage_notifications
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE item public.shortage_notifications%ROWTYPE;
BEGIN
  SELECT * INTO item FROM public.shortage_notifications WHERE notification_id = p_id
    AND lease_token = p_lease AND status = 'processing' AND lease_until > now() FOR UPDATE;
  IF NOT FOUND THEN RETURN; END IF;
  IF item.episode_id IS NOT NULL AND EXISTS (SELECT 1 FROM public.shortage_episodes e
    JOIN public.inventory_levels il USING (inventory_level_id) JOIN public.products p USING (product_id)
    JOIN public.locations l USING (location_id) WHERE e.episode_id = item.episode_id
      AND (e.resolved_at IS NOT NULL OR NOT p.is_active OR NOT l.is_active OR il.quantity_on_hand > p.reorder_level)) THEN
    UPDATE public.shortage_notifications SET status = CASE WHEN first_attempt_at IS NULL THEN 'cancelled' ELSE 'needs_review' END,
      lease_token = NULL, lease_until = NULL, last_error = 'Shortage resolved before send/retry', updated_at = now() WHERE notification_id = p_id;
    RETURN;
  END IF;
  IF item.first_attempt_at <= now() - interval '2 hours' OR item.send_attempts >= 6 THEN
    UPDATE public.shortage_notifications SET status = 'needs_review', lease_token = NULL, lease_until = NULL,
      last_error = 'Retry safety window exhausted', updated_at = now() WHERE notification_id = p_id;
    RETURN;
  END IF;
  IF item.key_fingerprint IS NOT NULL AND item.key_fingerprint <> p_key_fingerprint THEN
    UPDATE public.shortage_notifications SET status = 'needs_review', lease_token = NULL, lease_until = NULL,
      last_error = 'Bird key changed for an unresolved send; reconcile before retrying', updated_at = now() WHERE notification_id = p_id;
    RETURN;
  END IF;
  IF p_api_host IS NULL OR p_api_host NOT IN ('https://us1.platform.bird.com','https://eu1.platform.bird.com')
    OR p_key_fingerprint IS NULL OR p_key_fingerprint !~ '^[a-f0-9]{64}$' OR p_body IS NULL OR length(p_body) > 50000 THEN
    RAISE EXCEPTION 'Invalid frozen email request';
  END IF;
  PERFORM p_body::JSONB;
  RETURN QUERY UPDATE public.shortage_notifications SET request_body = coalesce(request_body, p_body),
    api_host = coalesce(api_host, p_api_host), key_fingerprint = coalesce(key_fingerprint, p_key_fingerprint),
    first_attempt_at = coalesce(first_attempt_at, now()), send_attempts = send_attempts + 1, updated_at = now()
  WHERE notification_id = p_id RETURNING *;
END;
$$;

CREATE FUNCTION public.finish_shortage_notification(p_id UUID, p_lease UUID, p_outcome TEXT,
  p_provider_id TEXT DEFAULT NULL, p_provider_status TEXT DEFAULT NULL, p_delivery JSONB DEFAULT NULL, p_error TEXT DEFAULT NULL)
RETURNS BOOLEAN LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE item public.shortage_notifications%ROWTYPE;
BEGIN
  IF p_outcome NOT IN ('accepted','delivered','failed','retry','needs_review') THEN RAISE EXCEPTION 'Invalid notification outcome'; END IF;
  SELECT * INTO item FROM public.shortage_notifications WHERE notification_id = p_id AND lease_token = p_lease AND status = 'processing' FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;
  IF p_outcome IN ('accepted','delivered') AND coalesce(p_provider_id, item.provider_message_id) IS NULL THEN RAISE EXCEPTION 'Provider message ID is required'; END IF;
  UPDATE public.shortage_notifications SET
    status = CASE WHEN p_outcome = 'retry' THEN CASE WHEN item.provider_message_id IS NULL THEN 'pending' ELSE 'accepted' END ELSE p_outcome END,
    provider_message_id = coalesce(item.provider_message_id, p_provider_id), provider_status = coalesce(p_provider_status, item.provider_status),
    delivery = coalesce(p_delivery, item.delivery),
    accepted_at = CASE WHEN p_outcome IN ('accepted','delivered') THEN coalesce(item.accepted_at, now()) ELSE item.accepted_at END,
    next_attempt_at = now() + CASE WHEN item.provider_message_id IS NOT NULL OR p_outcome = 'accepted' THEN interval '2 minutes'
      ELSE make_interval(secs => least(1800, 30 * power(2, least(item.send_attempts, 6)))::INTEGER) END,
    lease_token = NULL, lease_until = NULL, last_error = left(p_error, 1000), updated_at = now()
  WHERE notification_id = p_id;
  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.reconcile_shortages(), public.enqueue_shortage_test(UUID), public.shortage_notification_status(UUID),
  public.claim_shortage_notification(UUID), public.prepare_shortage_notification(UUID,UUID,TEXT,TEXT,TEXT),
  public.finish_shortage_notification(UUID,UUID,TEXT,TEXT,TEXT,JSONB,TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reconcile_shortages(), public.enqueue_shortage_test(UUID), public.shortage_notification_status(UUID),
  public.claim_shortage_notification(UUID), public.prepare_shortage_notification(UUID,UUID,TEXT,TEXT,TEXT),
  public.finish_shortage_notification(UUID,UUID,TEXT,TEXT,TEXT,JSONB,TEXT) TO service_role;
NOTIFY pgrst, 'reload schema';
COMMIT;
