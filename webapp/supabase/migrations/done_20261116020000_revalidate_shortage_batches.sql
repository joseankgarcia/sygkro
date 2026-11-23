BEGIN;
CREATE OR REPLACE FUNCTION public.prepare_shortage_notification(p_id UUID, p_lease UUID, p_body TEXT, p_api_host TEXT, p_key_fingerprint TEXT)
RETURNS SETOF public.shortage_notifications
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE item public.shortage_notifications%ROWTYPE;
  current_items JSONB; out_items JSONB; low_items JSONB; payload JSONB;
BEGIN
  -- Same short transaction lock as claiming; no lock spans the HTTP request.
  PERFORM pg_advisory_xact_lock(hashtext('sygkro-shortage-batch-claim'));
  SELECT * INTO item FROM public.shortage_notifications WHERE notification_id = p_id
    AND lease_token = p_lease AND status = 'processing' AND lease_until > now() FOR UPDATE;
  IF NOT FOUND THEN RETURN; END IF;
  IF item.kind = 'shortage' AND item.request_body IS NULL AND item.first_attempt_at IS NULL THEN
    -- Lock all relevant state through validation and freezing. Concurrent stock
    -- and catalogue edits either precede this snapshot or follow its commit.
    PERFORM n.notification_id FROM public.shortage_notifications n
      WHERE n.notification_id = p_id OR n.batch_leader_id = p_id
      ORDER BY n.notification_id FOR UPDATE;
    PERFORM il.inventory_level_id FROM public.shortage_notifications n
      JOIN public.shortage_episodes e USING (episode_id)
      JOIN public.inventory_levels il USING (inventory_level_id)
      JOIN public.products p USING (product_id) JOIN public.locations l USING (location_id)
      WHERE n.notification_id = p_id OR n.batch_leader_id = p_id
      ORDER BY il.inventory_level_id FOR SHARE OF il, e, p, l;
    UPDATE public.shortage_notifications n SET batch_leader_id = NULL,
      status = 'cancelled', last_error = 'Shortage recovered before request freeze', updated_at = now()
      WHERE n.batch_leader_id = p_id AND NOT EXISTS (
        SELECT 1 FROM public.shortage_episodes e JOIN public.inventory_levels il USING (inventory_level_id)
        JOIN public.products p USING (product_id) JOIN public.locations l USING (location_id)
        WHERE e.episode_id = n.episode_id AND e.resolved_at IS NULL AND p.is_active AND l.is_active
          AND il.quantity_on_hand <= p.reorder_level);
    SELECT coalesce(jsonb_agg(jsonb_build_object('name', p.product_name || ' (' || l.location_code || ', ' || u.code || ')',
      'quantity', il.quantity_on_hand, 'reorder_level', p.reorder_level) ORDER BY il.inventory_level_id), '[]'::jsonb)
      INTO current_items FROM public.shortage_notifications n
      JOIN public.shortage_episodes e USING (episode_id) JOIN public.inventory_levels il USING (inventory_level_id)
      JOIN public.products p USING (product_id) JOIN public.locations l USING (location_id)
      JOIN public.units_of_measure u USING (uom_id)
      WHERE (n.notification_id = p_id OR n.batch_leader_id = p_id)
        AND e.resolved_at IS NULL AND p.is_active AND l.is_active AND il.quantity_on_hand <= p.reorder_level;
    -- If the leader recovered, the existing cancellation path below releases
    -- surviving members for a new claim. No request/key has been sent yet.
    IF p_body::jsonb ? 'template' THEN
      SELECT coalesce(jsonb_agg(value), '[]'::jsonb) INTO out_items FROM jsonb_array_elements(current_items)
        WHERE (value->>'quantity')::numeric <= 0;
      SELECT coalesce(jsonb_agg(value), '[]'::jsonb) INTO low_items FROM jsonb_array_elements(current_items)
        WHERE (value->>'quantity')::numeric > 0;
      payload := p_body::jsonb;
      payload := jsonb_set(payload, '{template,parameters}', (payload #> '{template,parameters}') ||
        jsonb_build_object('out_of_stock_items', out_items, 'low_stock_items', low_items,
          'out_of_stock_count', jsonb_array_length(out_items), 'low_stock_count', jsonb_array_length(low_items),
          'total_shortages', jsonb_array_length(current_items)));
      IF octet_length((payload #> '{template,parameters}')::text) > 16000 THEN
        RAISE EXCEPTION 'Inventory template parameters exceed safe size limit';
      END IF;
      p_body := payload::text;
    END IF;
  END IF;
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

COMMIT;
