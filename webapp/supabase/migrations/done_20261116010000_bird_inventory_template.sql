-- Combined template sends retain per-episode deduplication and outcome rows.
-- Apply after done_20261111010000_shortage_notifications.sql. No existing rows are removed.
BEGIN;
ALTER TABLE public.shortage_notifications ADD COLUMN batch_leader_id UUID
  REFERENCES public.shortage_notifications(notification_id) ON DELETE RESTRICT;
CREATE INDEX shortage_notification_batch_members ON public.shortage_notifications(batch_leader_id)
  WHERE batch_leader_id IS NOT NULL;
CREATE OR REPLACE FUNCTION public.claim_shortage_notification(p_only_id UUID DEFAULT NULL)
RETURNS SETOF public.shortage_notifications
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE chosen public.shortage_notifications%ROWTYPE;
BEGIN
  -- Serialize the short claim transaction, never the provider request.
  PERFORM pg_advisory_xact_lock(hashtext('sygkro-shortage-batch-claim'));
  UPDATE public.shortage_notifications SET status = 'needs_review', updated_at = now(),
    last_error = 'Retry safety window exhausted; reconcile with Bird before any further send'
  WHERE provider_message_id IS NULL AND first_attempt_at IS NOT NULL
    AND (first_attempt_at <= now() - interval '2 hours' OR send_attempts >= 6)
    AND batch_leader_id IS NULL AND (status = 'pending' OR (status = 'processing' AND lease_until < now()));
  UPDATE public.shortage_notifications SET status = 'needs_review', updated_at = now(),
    last_error = 'Delivery remains unconfirmed after 24 hours; inspect the Bird message'
  WHERE provider_message_id IS NOT NULL AND accepted_at <= now() - interval '24 hours'
    AND batch_leader_id IS NULL AND (status = 'accepted' OR (status = 'processing' AND lease_until < now()));
  UPDATE public.shortage_notifications member SET status = leader.status,
    last_error = leader.last_error, updated_at = now()
    FROM public.shortage_notifications leader
    WHERE member.batch_leader_id = leader.notification_id AND leader.status = 'needs_review';
  SELECT * INTO chosen FROM public.shortage_notifications n
  WHERE n.batch_leader_id IS NULL AND (p_only_id IS NULL OR n.notification_id = p_only_id OR n.test_batch_id = p_only_id)
    AND n.next_attempt_at <= now()
    AND (n.status IN ('pending','accepted') OR (n.status = 'processing' AND n.lease_until < now()))
  ORDER BY n.next_attempt_at, n.created_at, n.notification_id LIMIT 1 FOR UPDATE SKIP LOCKED;
  IF NOT FOUND THEN RETURN; END IF;
  IF chosen.kind = 'shortage' AND chosen.first_attempt_at IS NULL THEN
    -- Retain every episode/mailbox row and its uniqueness constraint.
    -- Only the leader is eligible for HTTP processing and status polling.
    PERFORM 1 FROM public.shortage_notifications n
      WHERE n.recipient_email = chosen.recipient_email AND n.kind = 'shortage'
        AND n.status = 'pending' AND n.first_attempt_at IS NULL AND n.batch_leader_id IS NULL
      ORDER BY n.notification_id FOR UPDATE;
    UPDATE public.shortage_notifications n SET batch_leader_id = chosen.notification_id, updated_at = now()
      FROM public.shortage_episodes e, public.inventory_levels il, public.products p, public.locations l
      WHERE n.episode_id = e.episode_id AND e.inventory_level_id = il.inventory_level_id
        AND il.product_id = p.product_id AND il.location_id = l.location_id
        AND e.resolved_at IS NULL AND p.is_active AND l.is_active AND il.quantity_on_hand <= p.reorder_level
        AND n.recipient_email = chosen.recipient_email AND n.recipient_user_id = chosen.recipient_user_id
        AND n.kind = 'shortage' AND n.status = 'pending' AND n.first_attempt_at IS NULL
        AND n.batch_leader_id IS NULL AND n.notification_id <> chosen.notification_id;
    UPDATE public.shortage_notifications SET snapshot = snapshot || jsonb_build_object(
      'manager_name', coalesce((SELECT nullif(btrim(u.display_name), '')
        FROM public.app_users u WHERE u.user_id = chosen.recipient_user_id), 'Manager'),
      'items', (SELECT coalesce(jsonb_agg(jsonb_build_object(
        'inventory_level_id', il.inventory_level_id,
        'name', p.product_name || ' (' || l.location_code || ', ' || u.code || ')',
        'quantity', il.quantity_on_hand, 'reorder_level', p.reorder_level) ORDER BY il.inventory_level_id), '[]'::jsonb)
        FROM public.shortage_notifications n JOIN public.shortage_episodes e USING (episode_id)
        JOIN public.inventory_levels il USING (inventory_level_id)
        JOIN public.products p USING (product_id) JOIN public.locations l USING (location_id)
        JOIN public.units_of_measure u USING (uom_id)
        WHERE (n.notification_id = chosen.notification_id OR n.batch_leader_id = chosen.notification_id)
          AND e.resolved_at IS NULL AND p.is_active AND l.is_active AND il.quantity_on_hand <= p.reorder_level))
      WHERE notification_id = chosen.notification_id;
  END IF;
  RETURN QUERY UPDATE public.shortage_notifications SET status = 'processing', lease_token = gen_random_uuid(),
    lease_until = now() + interval '2 minutes', updated_at = now()
  WHERE notification_id = chosen.notification_id RETURNING *;
END;
$$;
CREATE OR REPLACE FUNCTION public.prepare_shortage_notification(p_id UUID, p_lease UUID, p_body TEXT, p_api_host TEXT, p_key_fingerprint TEXT)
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
    UPDATE public.shortage_notifications SET
      batch_leader_id = CASE WHEN first_attempt_at IS NULL THEN NULL ELSE batch_leader_id END,
      status = CASE WHEN first_attempt_at IS NULL THEN 'pending' ELSE 'needs_review' END, updated_at = now()
      WHERE batch_leader_id = p_id;
    RETURN;
  END IF;
  IF item.episode_id IS NOT NULL AND EXISTS (SELECT 1 FROM public.shortage_episodes e
    JOIN public.inventory_levels il USING (inventory_level_id) JOIN public.products p USING (product_id)
    JOIN public.locations l USING (location_id) WHERE e.episode_id = item.episode_id
      AND (e.resolved_at IS NOT NULL OR NOT p.is_active OR NOT l.is_active OR il.quantity_on_hand > p.reorder_level)) THEN
    UPDATE public.shortage_notifications SET status = CASE WHEN first_attempt_at IS NULL THEN 'cancelled' ELSE 'needs_review' END,
      lease_token = NULL, lease_until = NULL, last_error = 'Shortage resolved before send/retry', updated_at = now() WHERE notification_id = p_id;
    UPDATE public.shortage_notifications SET
      batch_leader_id = CASE WHEN first_attempt_at IS NULL THEN NULL ELSE batch_leader_id END,
      status = CASE WHEN first_attempt_at IS NULL THEN 'pending' ELSE 'needs_review' END, updated_at = now()
      WHERE batch_leader_id = p_id;
    RETURN;
  END IF;
  IF item.first_attempt_at <= now() - interval '2 hours' OR item.send_attempts >= 6 THEN
    UPDATE public.shortage_notifications SET status = 'needs_review', lease_token = NULL, lease_until = NULL,
      last_error = 'Retry safety window exhausted', updated_at = now() WHERE notification_id = p_id;
    UPDATE public.shortage_notifications SET
      batch_leader_id = CASE WHEN first_attempt_at IS NULL THEN NULL ELSE batch_leader_id END,
      status = CASE WHEN first_attempt_at IS NULL THEN 'pending' ELSE 'needs_review' END, updated_at = now()
      WHERE batch_leader_id = p_id;
    RETURN;
  END IF;
  IF item.key_fingerprint IS NOT NULL AND item.key_fingerprint <> p_key_fingerprint THEN
    UPDATE public.shortage_notifications SET status = 'needs_review', lease_token = NULL, lease_until = NULL,
      last_error = 'Bird key changed for an unresolved send; reconcile before retrying', updated_at = now() WHERE notification_id = p_id;
    UPDATE public.shortage_notifications SET
      batch_leader_id = CASE WHEN first_attempt_at IS NULL THEN NULL ELSE batch_leader_id END,
      status = CASE WHEN first_attempt_at IS NULL THEN 'pending' ELSE 'needs_review' END, updated_at = now()
      WHERE batch_leader_id = p_id;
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
  UPDATE public.shortage_notifications SET first_attempt_at = coalesce(first_attempt_at, now()),
    send_attempts = send_attempts + 1, status = 'processing', updated_at = now()
    WHERE batch_leader_id = p_id;
  RETURN QUERY UPDATE public.shortage_notifications SET request_body = coalesce(request_body, p_body),
    api_host = coalesce(api_host, p_api_host), key_fingerprint = coalesce(key_fingerprint, p_key_fingerprint),
    first_attempt_at = coalesce(first_attempt_at, now()), send_attempts = send_attempts + 1, updated_at = now()
  WHERE notification_id = p_id RETURNING *;
END;
$$;
CREATE OR REPLACE FUNCTION public.finish_shortage_notification(p_id UUID, p_lease UUID, p_outcome TEXT,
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
  UPDATE public.shortage_notifications member SET status = leader.status,
    accepted_at = leader.accepted_at, next_attempt_at = leader.next_attempt_at,
    provider_status = leader.provider_status, delivery = leader.delivery, last_error = leader.last_error, updated_at = now()
    FROM public.shortage_notifications leader
    WHERE leader.notification_id = p_id AND member.batch_leader_id = p_id;
  RETURN true;
END;
$$;
COMMIT;
