-- INTEGRATION TEST: isolated/local Supabase ONLY, after the migrations.
-- Do not run against a shared/production project. No HTTP calls or emails.
-- Fixture rows roll back (identity sequences can still advance).
BEGIN;
DO $$
DECLARE marker TEXT := gen_random_uuid()::TEXT;
  unit_id SMALLINT; product_uuid UUID; location_uuid UUID; level_uuid UUID;
  first_episode UUID; job_id UUID; next_job_id UUID; n INTEGER; recipient_total INTEGER;
  manager_id UUID := gen_random_uuid(); admin_id UUID := gen_random_uuid(); guest_id UUID := gen_random_uuid(); late_id UUID := gen_random_uuid();
  manager_email TEXT; batch_id UUID;
  job public.shortage_notifications%ROWTYPE; frozen TEXT;
BEGIN
  PERFORM set_config('request.jwt.claims','{}',true);
  PERFORM set_config('request.jwt.claim.sub','',true);
  IF has_function_privilege('authenticated', 'public.reconcile_shortages()', 'EXECUTE')
    OR has_function_privilege('anon', 'public.claim_shortage_notification(uuid)', 'EXECUTE')
    OR has_table_privilege('authenticated', 'public.shortage_notifications', 'INSERT') THEN
    RAISE EXCEPTION 'Browser roles must not enqueue/claim/send notification jobs';
  END IF;
  manager_email := 'manager-' || marker || '@example.com';
  INSERT INTO auth.users(id,email,email_confirmed_at) VALUES
    (manager_id,manager_email,now()), (admin_id,'admin-' || marker || '@example.com',now()),
    (guest_id,'guest-' || marker || '@example.com',now());
  UPDATE public.app_users SET role_code = 'manager', email = 'stale-cache-' || marker || '@example.com' WHERE user_id = manager_id;
  UPDATE public.app_users SET role_code = 'admin' WHERE user_id = admin_id;
  IF EXISTS (SELECT 1 FROM private.shortage_recipients WHERE user_id = guest_id) THEN RAISE EXCEPTION 'Guest must not be a recipient'; END IF;
  IF NOT EXISTS (SELECT 1 FROM private.shortage_recipients WHERE user_id = manager_id AND email = manager_email) THEN
    RAISE EXCEPTION 'Recipient lookup must use canonical verified Auth email, not cached app_users email';
  END IF;
  UPDATE public.app_users SET is_active = false WHERE user_id = manager_id;
  IF EXISTS (SELECT 1 FROM private.shortage_recipients WHERE user_id = manager_id) THEN RAISE EXCEPTION 'Suspended manager must be excluded'; END IF;
  UPDATE public.app_users SET is_active = true WHERE user_id = manager_id;
  UPDATE auth.users SET banned_until = now() + interval '1 day' WHERE id = manager_id;
  IF EXISTS (SELECT 1 FROM private.shortage_recipients WHERE user_id = manager_id) THEN RAISE EXCEPTION 'Banned Auth user must be excluded'; END IF;
  UPDATE auth.users SET banned_until = NULL WHERE id = manager_id;
  SELECT count(*) INTO recipient_total FROM private.shortage_recipients;
  IF recipient_total < 2 THEN RAISE EXCEPTION 'Both manager and admin must be recipients'; END IF;
  frozen := jsonb_build_object('to',jsonb_build_array(manager_email),'subject','SQL fixture only')::TEXT;
  INSERT INTO public.units_of_measure(code,name) VALUES ('TEST_' || marker,'Test ' || marker) RETURNING uom_id INTO unit_id;
  INSERT INTO public.locations(location_code,location_name,location_type)
    VALUES ('TEST_' || marker,'Test stock room ' || marker,'storage') RETURNING location_id INTO location_uuid;
  INSERT INTO public.products(product_name,sku,default_uom_id,reorder_level,reorder_quantity)
    VALUES ('Test cups ' || marker,'TEST_' || marker,unit_id,10,20) RETURNING product_id INTO product_uuid;
  INSERT INTO public.inventory_events(product_id,location_id,uom_id,event_type,quantity_delta,notes,reference)
    VALUES (product_uuid,location_uuid,unit_id,'INITIAL',12,'Fixture opening stock','FIXTURE-OPEN');
  SELECT inventory_level_id INTO level_uuid FROM public.inventory_levels
    WHERE product_id = product_uuid AND location_id = location_uuid AND uom_id = unit_id;
  PERFORM public.reconcile_shortages();
  SELECT count(*) INTO n FROM public.shortage_episodes WHERE inventory_level_id = level_uuid;
  IF n <> 0 THEN RAISE EXCEPTION 'Healthy stock must not create an episode'; END IF;

  INSERT INTO public.inventory_events(product_id,location_id,uom_id,event_type,quantity_delta,notes)
    VALUES (product_uuid,location_uuid,unit_id,'ISSUE',-3,'Fixture issue');
  PERFORM public.reconcile_shortages();
  SELECT episode_id INTO first_episode FROM public.shortage_episodes WHERE inventory_level_id = level_uuid AND resolved_at IS NULL;
  SELECT notification_id INTO job_id FROM public.shortage_notifications WHERE episode_id = first_episode AND recipient_user_id = manager_id;
  IF job_id IS NULL THEN RAISE EXCEPTION 'Ledger-driven shortage must create a job'; END IF;
  PERFORM public.reconcile_shortages();
  INSERT INTO public.inventory_events(product_id,location_id,uom_id,event_type,quantity_delta,notes)
    VALUES (product_uuid,location_uuid,unit_id,'ISSUE',-1,'Fixture issue');
  PERFORM public.reconcile_shortages();
  SELECT count(*) INTO n FROM public.shortage_notifications WHERE episode_id = first_episode;
  IF n <> recipient_total THEN RAISE EXCEPTION 'Each eligible mailbox needs exactly one delivery per episode'; END IF;
  INSERT INTO auth.users(id,email,email_confirmed_at) VALUES (late_id,'late-manager-' || marker || '@example.com',now());
  UPDATE public.app_users SET role_code = 'manager' WHERE user_id = late_id;
  PERFORM public.reconcile_shortages();
  IF NOT EXISTS (SELECT 1 FROM public.shortage_notifications WHERE episode_id = first_episode AND recipient_user_id = late_id) THEN
    RAISE EXCEPTION 'A newly eligible manager must join an ongoing shortage';
  END IF;
  recipient_total := recipient_total + 1;


  -- A second product in the same mailbox batch: zero available stock.
  INSERT INTO public.products(product_name,sku,default_uom_id,reorder_level,reorder_quantity)
    VALUES ('Empty plates ' || marker,'EMPTY_' || marker,unit_id,10,20) RETURNING product_id INTO product_uuid;
  INSERT INTO public.inventory_events(product_id,location_id,uom_id,event_type,quantity_delta,notes)
    VALUES (product_uuid,location_uuid,unit_id,'INITIAL',0,'Fixture zero-stock position');
  PERFORM public.reconcile_shortages();
  SELECT * INTO job FROM public.claim_shortage_notification(job_id);
  IF jsonb_array_length(job.snapshot->'items') <> 2 THEN RAISE EXCEPTION 'Both products must be in one snapshot'; END IF;
  SELECT count(*) INTO n FROM public.shortage_notifications WHERE batch_leader_id = job_id;
  IF n <> 1 THEN RAISE EXCEPTION 'Second episode must remain linked to the leader'; END IF;
  IF EXISTS (SELECT 1 FROM public.claim_shortage_notification(
    (SELECT notification_id FROM public.shortage_notifications WHERE batch_leader_id = job_id LIMIT 1))) THEN
    RAISE EXCEPTION 'A batch member must not be sent separately';
  END IF;
  -- Simulate inventory recovery after claim but before preparation.
  INSERT INTO public.inventory_events(product_id,location_id,uom_id,event_type,quantity_delta,notes)
    VALUES (product_uuid,location_uuid,unit_id,'RECEIVE',20,'Fixture recovery receipt');
  frozen := jsonb_build_object('to',jsonb_build_array(manager_email),'template',jsonb_build_object(
    'slug','inventory-shortage-alert','parameters',jsonb_build_object('manager_name','Manager','dashboard_url','',
    'out_of_stock_items','[]'::jsonb,'low_stock_items','[]'::jsonb,'total_shortages',2)))::text;
  SELECT * INTO job FROM public.prepare_shortage_notification(job.notification_id,job.lease_token,frozen,'https://us1.platform.bird.com',repeat('a',64));
  IF job.request_body::jsonb #>> '{template,parameters,total_shortages}' <> '1' THEN
    RAISE EXCEPTION 'Recovered member must be excluded before freeze'; END IF;
  IF job.request_body::jsonb #>> '{template,parameters,out_of_stock_count}' <> '0' THEN
    RAISE EXCEPTION 'Recovered out-of-stock member must not appear'; END IF;
  IF job.request_body::jsonb #>> '{template,parameters,low_stock_count}' <> '1' THEN
    RAISE EXCEPTION 'Remaining low stock count must be one'; END IF;
  IF EXISTS (SELECT 1 FROM public.shortage_notifications WHERE batch_leader_id = job_id) THEN
    RAISE EXCEPTION 'Recovered member must be detached from delivery propagation'; END IF;
  IF EXISTS (SELECT 1 FROM public.claim_shortage_notification(job_id)) THEN
    RAISE EXCEPTION 'Active lease must prevent a competing claim'; END IF;
  frozen := job.request_body;
  PERFORM public.finish_shortage_notification(job.notification_id,job.lease_token,'retry',NULL,NULL,NULL,'Mock Bird HTTP 503');
  UPDATE public.shortage_notifications SET next_attempt_at = now() - interval '1 second' WHERE notification_id = job_id;
  SELECT * INTO job FROM public.claim_shortage_notification(job_id);
  SELECT * INTO job FROM public.prepare_shortage_notification(job.notification_id,job.lease_token,frozen,'https://us1.platform.bird.com',repeat('a',64));
  IF job.request_body <> frozen THEN RAISE EXCEPTION 'Retry bytes changed'; END IF;
END;
$$;
ROLLBACK;
-- INTEGRATION TEST: isolated/local Supabase ONLY, after the migrations.
-- Do not run against a shared/production project. No HTTP calls or emails.
-- Fixture rows roll back (identity sequences can still advance).
BEGIN;
DO $$
DECLARE marker TEXT := gen_random_uuid()::TEXT;
  unit_id SMALLINT; product_uuid UUID; location_uuid UUID; level_uuid UUID;
  first_episode UUID; job_id UUID; next_job_id UUID; n INTEGER; recipient_total INTEGER;
  manager_id UUID := gen_random_uuid(); admin_id UUID := gen_random_uuid(); guest_id UUID := gen_random_uuid(); late_id UUID := gen_random_uuid();
  manager_email TEXT; batch_id UUID;
  job public.shortage_notifications%ROWTYPE; frozen TEXT;
BEGIN
  PERFORM set_config('request.jwt.claims','{}',true);
  PERFORM set_config('request.jwt.claim.sub','',true);
  IF has_function_privilege('authenticated', 'public.reconcile_shortages()', 'EXECUTE')
    OR has_function_privilege('anon', 'public.claim_shortage_notification(uuid)', 'EXECUTE')
    OR has_table_privilege('authenticated', 'public.shortage_notifications', 'INSERT') THEN
    RAISE EXCEPTION 'Browser roles must not enqueue/claim/send notification jobs';
  END IF;
  manager_email := 'manager-' || marker || '@example.com';
  INSERT INTO auth.users(id,email,email_confirmed_at) VALUES
    (manager_id,manager_email,now()), (admin_id,'admin-' || marker || '@example.com',now()),
    (guest_id,'guest-' || marker || '@example.com',now());
  UPDATE public.app_users SET role_code = 'manager', email = 'stale-cache-' || marker || '@example.com' WHERE user_id = manager_id;
  UPDATE public.app_users SET role_code = 'admin' WHERE user_id = admin_id;
  IF EXISTS (SELECT 1 FROM private.shortage_recipients WHERE user_id = guest_id) THEN RAISE EXCEPTION 'Guest must not be a recipient'; END IF;
  IF NOT EXISTS (SELECT 1 FROM private.shortage_recipients WHERE user_id = manager_id AND email = manager_email) THEN
    RAISE EXCEPTION 'Recipient lookup must use canonical verified Auth email, not cached app_users email';
  END IF;
  UPDATE public.app_users SET is_active = false WHERE user_id = manager_id;
  IF EXISTS (SELECT 1 FROM private.shortage_recipients WHERE user_id = manager_id) THEN RAISE EXCEPTION 'Suspended manager must be excluded'; END IF;
  UPDATE public.app_users SET is_active = true WHERE user_id = manager_id;
  UPDATE auth.users SET banned_until = now() + interval '1 day' WHERE id = manager_id;
  IF EXISTS (SELECT 1 FROM private.shortage_recipients WHERE user_id = manager_id) THEN RAISE EXCEPTION 'Banned Auth user must be excluded'; END IF;
  UPDATE auth.users SET banned_until = NULL WHERE id = manager_id;
  SELECT count(*) INTO recipient_total FROM private.shortage_recipients;
  IF recipient_total < 2 THEN RAISE EXCEPTION 'Both manager and admin must be recipients'; END IF;
  frozen := jsonb_build_object('to',jsonb_build_array(manager_email),'subject','SQL fixture only')::TEXT;
  INSERT INTO public.units_of_measure(code,name) VALUES ('TEST_' || marker,'Test ' || marker) RETURNING uom_id INTO unit_id;
  INSERT INTO public.locations(location_code,location_name,location_type)
    VALUES ('TEST_' || marker,'Test stock room ' || marker,'storage') RETURNING location_id INTO location_uuid;
  INSERT INTO public.products(product_name,sku,default_uom_id,reorder_level,reorder_quantity)
    VALUES ('Test cups ' || marker,'TEST_' || marker,unit_id,10,20) RETURNING product_id INTO product_uuid;
  INSERT INTO public.inventory_events(product_id,location_id,uom_id,event_type,quantity_delta,notes,reference)
    VALUES (product_uuid,location_uuid,unit_id,'INITIAL',12,'Fixture opening stock','FIXTURE-OPEN');
  SELECT inventory_level_id INTO level_uuid FROM public.inventory_levels
    WHERE product_id = product_uuid AND location_id = location_uuid AND uom_id = unit_id;
  PERFORM public.reconcile_shortages();
  SELECT count(*) INTO n FROM public.shortage_episodes WHERE inventory_level_id = level_uuid;
  IF n <> 0 THEN RAISE EXCEPTION 'Healthy stock must not create an episode'; END IF;

  INSERT INTO public.inventory_events(product_id,location_id,uom_id,event_type,quantity_delta,notes)
    VALUES (product_uuid,location_uuid,unit_id,'ISSUE',-3,'Fixture issue');
  PERFORM public.reconcile_shortages();
  SELECT episode_id INTO first_episode FROM public.shortage_episodes WHERE inventory_level_id = level_uuid AND resolved_at IS NULL;
  SELECT notification_id INTO job_id FROM public.shortage_notifications WHERE episode_id = first_episode AND recipient_user_id = manager_id;
  IF job_id IS NULL THEN RAISE EXCEPTION 'Ledger-driven shortage must create a job'; END IF;
  PERFORM public.reconcile_shortages();
  INSERT INTO public.inventory_events(product_id,location_id,uom_id,event_type,quantity_delta,notes)
    VALUES (product_uuid,location_uuid,unit_id,'ISSUE',-1,'Fixture issue');
  PERFORM public.reconcile_shortages();
  SELECT count(*) INTO n FROM public.shortage_notifications WHERE episode_id = first_episode;
  IF n <> recipient_total THEN RAISE EXCEPTION 'Each eligible mailbox needs exactly one delivery per episode'; END IF;
  INSERT INTO auth.users(id,email,email_confirmed_at) VALUES (late_id,'late-manager-' || marker || '@example.com',now());
  UPDATE public.app_users SET role_code = 'manager' WHERE user_id = late_id;
  PERFORM public.reconcile_shortages();
  IF NOT EXISTS (SELECT 1 FROM public.shortage_notifications WHERE episode_id = first_episode AND recipient_user_id = late_id) THEN
    RAISE EXCEPTION 'A newly eligible manager must join an ongoing shortage';
  END IF;
  recipient_total := recipient_total + 1;


  -- A second product in the same mailbox batch: zero available stock.
  INSERT INTO public.products(product_name,sku,default_uom_id,reorder_level,reorder_quantity)
    VALUES ('Empty plates ' || marker,'EMPTY_' || marker,unit_id,10,20) RETURNING product_id INTO product_uuid;
  INSERT INTO public.inventory_events(product_id,location_id,uom_id,event_type,quantity_delta,notes)
    VALUES (product_uuid,location_uuid,unit_id,'INITIAL',0,'Fixture zero-stock position');
  PERFORM public.reconcile_shortages();
  SELECT * INTO job FROM public.claim_shortage_notification(job_id);
  IF jsonb_array_length(job.snapshot->'items') <> 2 THEN RAISE EXCEPTION 'Both products must be in one snapshot'; END IF;
  SELECT count(*) INTO n FROM public.shortage_notifications WHERE batch_leader_id = job_id;
  IF n <> 1 THEN RAISE EXCEPTION 'Second episode must remain linked to the leader'; END IF;
  IF EXISTS (SELECT 1 FROM public.claim_shortage_notification(
    (SELECT notification_id FROM public.shortage_notifications WHERE batch_leader_id = job_id LIMIT 1))) THEN
    RAISE EXCEPTION 'A batch member must not be sent separately';
  END IF;
  INSERT INTO public.inventory_events(product_id,location_id,uom_id,event_type,quantity_delta,notes)
    SELECT il.product_id,il.location_id,il.uom_id,'RECEIVE',20,'Fixture recovery receipt'
    FROM public.shortage_notifications n JOIN public.shortage_episodes e USING(episode_id)
    JOIN public.inventory_levels il USING(inventory_level_id)
    WHERE n.notification_id = job_id OR n.batch_leader_id = job_id;
  IF EXISTS (SELECT 1 FROM public.prepare_shortage_notification(job.notification_id,job.lease_token,frozen,'https://us1.platform.bird.com',repeat('a',64))) THEN
    RAISE EXCEPTION 'Entirely recovered batch must not prepare a send'; END IF;
  IF EXISTS (SELECT 1 FROM public.shortage_notifications WHERE notification_id = job_id AND
    (status <> 'cancelled' OR first_attempt_at IS NOT NULL OR request_body IS NOT NULL)) THEN
    RAISE EXCEPTION 'Recovered leader must be cancelled without freezing or attempting'; END IF;
  IF EXISTS (SELECT 1 FROM public.shortage_notifications WHERE batch_leader_id = job_id) THEN
    RAISE EXCEPTION 'Recovered members must be detached'; END IF;
END;
$$;
ROLLBACK;
