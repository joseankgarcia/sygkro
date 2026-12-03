# Automated shortage notifications — task 2.3

> The combined Bird template update is documented in [Bird template audit and rollout](bird-template-audit.md).
> It supersedes the per-product sending/configuration instructions below: pending
> products are now grouped per recipient, using a new batch-link migration and
> `BIRD_TEMPLATE_SLUG`, `BIRD_API_URL`, and `SHORTAGE_DASHBOARD_URL` configuration.

## Implementation and activation status

Implemented locally: committed-stock shortage detection, durable email queue,
scheduled worker, bounded retries, duplicate prevention and Bird delivery polling.
No frontend pages, controls, styles, routes or stock-ledger behavior changed.

**Not activated or live-tested:** no migrations, Edge deployment, cron activation
or real emails were executed by this implementation. The sender was confirmed as
`alerts@mail.rufuslab.com`. Recipients are selected dynamically from Supabase;
no fixed To address or recipient environment variable is required. Delivery
remains an acceptance test before calling task 2.3 operationally complete.

## Dynamic manager/admin recipients

The private database view joins `app_users` to `auth.users` by user UUID. A
recipient must be an active application `manager` or `admin`, with a current,
verified Auth email and no active Auth ban. Cached `app_users.email` is not used.
Servers, guests, suspended/deleted users, missing addresses and unverified emails
are excluded. Duplicate normalized mailbox addresses receive only one copy.

There is no tenant/location assignment model in the current schema, so the scope
is **all eligible managers/admins in this Supabase project**. Location-specific
routing would require explicit assignment data; no assignments are invented.

Each shortage episode fans out into one delivery record per eligible mailbox,
with its own provider message ID, frozen payload, idempotency key and retry state.
Messages have exactly one To address: recipients do not see other users' addresses,
and retrying one failure cannot resend successful recipients' copies. Every scan
can add newly eligible users to an ongoing shortage without repeating existing
mailboxes. Eligibility is checked again just before each POST. Role removal,
suspension, ban or an Auth email change cancels an unattempted old-address job;
an already attempted/uncertain job requires review and is never redirected.
Unattempted shortage jobs can resume if the same mailbox becomes eligible again.

Test batches snapshot the eligible audience once. Reusing a test UUID never
expands that test batch or repeats a recipient. With no eligible recipients,
processing reports zero and a test batch has `no_recipients` status; there is no
fallback address. Existing accepted messages may still be polled for delivery
after membership changes, but are not resent.

## Detection and duplicate policy

- Every minute, the worker reads committed `inventory_levels` balances maintained
  by the existing immutable inventory-event processor. It does not depend on an
  open browser or a frontend action calling Bird.
- A shortage is `quantity_on_hand <= products.reorder_level`, including zero/out
  of stock. A saved threshold of zero therefore enables out-of-stock alerts; it
  does not disable alerts. Product and location must be active.
- The existing product-level threshold applies separately to each configured
  location/UOM position. This change does not introduce per-position threshold
  editing or infer unit conversions. Catalogue-only products without an inventory
  position are not evaluated until a position is configured.
- One open episode per `inventory_level_id` and one queue record per
  `(episode_id, recipient_email)` are enforced by unique indexes. More issues/counts
  while the observed shortage continues do not repeat mail to an existing recipient.
- A scan observing stock above threshold resolves the episode. A later scan
  observing another shortage creates a new logical send. Recovery and another
  dip entirely between scans count as one observed episode. Resolved/inactive
  positions cancel unattempted messages before sending.
- The first scan also detects already-low stock. Enabling the schedule may create
  a backlog; each invocation handles at most three send/status jobs to bound
  execution time and mail volume. More jobs remain queued.
- Concurrent workers claim jobs with row locks, SKIP LOCKED and two-minute leases.
  Before the HTTP call the exact request text, host and key fingerprint are frozen.
  Retries use the same bytes and `sygkro-shortage/<notification UUID>` key.
- Bird documents a three-hour idempotency retention window. This implementation
  stops unknown sends after two hours or six attempts and marks `needs_review`.
  It never generates a replacement key automatically. Key changes during an
  unresolved send also require review. Do not rotate keys/workspaces until
  unresolved requests have been reconciled. An already prepared retry retains
  its original eligible recipient and body. Changed/revoked recipient eligibility
  stops further POSTs rather than changing an uncertain send's target.
- A 202/accepted response is **not** delivery. The worker polls the saved Bird
  message ID. Only sufficient delivered-recipient counts mark `delivered`.
  Bounces/rejections and partial failures are recorded; accepted mail is never
  retried as a fresh send. Unconfirmed delivery after 24 hours requires review.
- A timeout after provider acceptance or a failed database acknowledgement uses
  replay after the lease/backoff expires. An expired/uncertain outcome is never
  blindly resent. This is bounded duplicate prevention, not an unconditional
  distributed exactly-once delivery promise.

The ledger and Phase 1 migrations are prerequisites. `reconcile_shortages()`
scans balances and creates/resolves episodes; it does not alter stock or events.

## Required files and deployment order

1. Review/apply `supabase/migrations/20261111010000_shortage_notifications.sql`
   through the normal migration process, after the existing initial and Phase 1
   schemas. Do not rerun historical migrations. The migration installs only
   tables/RPCs, not the live cron job, and reloads the PostgREST schema cache.
2. Review active manager/admin accounts, configure server-side Edge secrets,
   deploy the updated `send-bird-email`, and
   perform the isolated delivery/duplicate test below.
3. Enable the schedule separately with
   `supabase/setup/shortage-notifications-cron.sql` after the test succeeds.

This updates the still-unapplied draft shortage migration. If the earlier
single-message draft was already installed manually, do not rerun this CREATE
script over existing tables; request an additive upgrade that preserves the
existing queue's sent/uncertain outcomes.

The following new RPCs must exist before invoking the updated function:

```text
reconcile_shortages()
enqueue_shortage_test(p_test_id uuid)
shortage_notification_status(p_id uuid)
claim_shortage_notification(p_only_id uuid default null)
prepare_shortage_notification(p_id uuid, p_lease uuid, p_body text,
                              p_api_host text, p_key_fingerprint text)
finish_shortage_notification(p_id uuid, p_lease uuid, p_outcome text,
  p_provider_id text default null, p_provider_status text default null,
  p_delivery jsonb default null, p_error text default null)
```

They are executable only by `service_role`. The private recipient view is not
exposed to browser roles. Browser roles cannot enqueue, claim,
prepare or finish jobs. Tables have RLS; administrators with `iam.manage` can
read diagnostic rows, while managers/servers/guests cannot read recipient payloads.
Stock-write permissions, unit permissions and IAM mappings are unchanged.

## Bird and Edge Function configuration

Copy `supabase/functions/send-bird-email/.env.example` to an ignored local file,
such as `supabase/functions/send-bird-email/.env.local`. Supply:

```dotenv
BIRD_API_KEY=YOUR_REGIONAL_BIRD_EMAIL_API_KEY
BIRD_FROM_EMAIL=alerts@mail.rufuslab.com
SHORTAGE_WORKER_TOKEN=YOUR_RANDOM_SECRET_AT_LEAST_32_CHARACTERS
```

There is no `SHORTAGE_RECIPIENTS` setting. Manager/admin recipients come from
Supabase, not a manually maintained list. Review the accounts before activation;
changing their roles, active state or Auth emails changes eligibility. Missing
sender/key settings return HTTP 503 before any queue claim or send.

Bird HTTP 422 failures are permanent for that queued send. `E04006` means the
configured `BIRD_FROM_EMAIL` domain is not verified in the Bird workspace and
region selected by `BIRD_API_KEY`; check the exact sender domain, its DNS/domain
status, the workspace, and the key's region. `E04011` means a recipient uses a
reserved test domain (such as `example.com`); inspect
`private.shortage_recipients` and use a real, verified Supabase Auth email for
that account. The function records Bird's code, name, field paths and request ID
when available, without persisting Bird's free-form response text or secrets.
Older failed rows retain only the HTTP status and code. A failed test UUID will
not resend after configuration is fixed; preserve it for diagnosis and use a new
UUID only for a deliberate, separately reviewed test.

- [Bird E04006](https://bird.com/docs/api/errors/E04006)
- [Bird E04011](https://bird.com/docs/api/errors/E04011)

As the database owner, preview the actual eligible audience before enabling mail:

```sql
SELECT user_id, email FROM private.shortage_recipients ORDER BY email;
```

The subdomain must be a verified sending domain in the Bird workspace, with the
required DNS authentication completed. `mail.rufuslab.com` is the sender domain,
**not** the HTTP API host. The API key selects `us1.platform.bird.com` or
`eu1.platform.bird.com` as in the working standalone integration.

Use Supabase Dashboard Edge Function secrets, or run the following manually from
`webapp` after linking the correct project:

```text
npx supabase secrets set --env-file supabase/functions/send-bird-email/.env.local
npx supabase functions deploy send-bird-email --project-ref YOUR_PROJECT_REF
```

Supabase supplies `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` to the function.
Never place Bird/service/worker secrets in `VITE_*` variables or commit real
`.env.local` values. No service-role credential is used in React.

`supabase/config.toml` disables the legacy gateway JWT check for this function
because the scheduler uses a dedicated token. The handler itself verifies:

- An active authenticated administrator for manual test/status/process actions,
  using Auth `getUser()` and the actual `app_users` record; or
- The dedicated worker token for `action=process` only.

Publishable/anon keys, inactive accounts, managers, servers and guests cannot
invoke privileged email actions. Recipients, subject and HTML cannot be supplied
by the caller, preventing the endpoint from becoming a general mail relay.

## Real delivery and duplicate test (explicit opt-in)

This test sends **real email to ALL eligible managers/admins**, unlike `npm test`.
First review the eligible accounts, apply the migration and deploy the function
to an isolated/test project. Use an
active administrator's session access token, not a service key or anon key.

From PowerShell in `webapp`, set process environment variables without saving
tokens in tracked files:

```powershell
$env:SUPABASE_URL = 'https://YOUR_PROJECT_REF.supabase.co'
$env:SYGKRO_ADMIN_ACCESS_TOKEN = 'YOUR_ADMIN_SESSION_ACCESS_TOKEN'
node scripts/test-shortage-delivery.mjs
```

The script prints its test batch UUID before invoking the API, enqueues the
test twice with that same batch UUID, checks that already-attempted recipients'
send counts/provider IDs do not change, then processes only that batch and waits
up to about eight minutes for delivery to all batch recipients. Each recipient
has a separate message ID; remaining recipients can get their first copy on a
later processing tick. It does not send unrelated pending shortages.
Delivered means the recipient mail server accepted it; inspect the inbox/spam
folder as a separate human check.

If interrupted, reuse the printed UUID:

```text
node scripts/test-shortage-delivery.mjs PRINTED_NOTIFICATION_UUID
```

Do not create a fresh UUID to recover from an unknown send. For a confirmed
permanent provider rejection, correct configuration and deliberately start a
separate test. Keep the original failed/unknown record for diagnosis.

Manual HTTP actions use POST with `Authorization: Bearer ADMIN_ACCESS_TOKEN`:

```json
{"action":"test","test_id":"YOUR_STABLE_TEST_UUID"}
```

```json
{"action":"process","notification_id":"YOUR_NOTIFICATION_UUID"}
```

```json
{"action":"status","notification_id":"YOUR_NOTIFICATION_UUID"}
```

An empty JSON body retains the old administrator-only standalone test behavior,
now through the durable queue. Supply `test_id` explicitly for retryable tests.

## Enable the automatic schedule

After the isolated delivery test passes, add these secrets in **Supabase Vault**:

- `sygkro_project_url`: the standard `https://YOUR_PROJECT_REF.supabase.co` URL.
- `sygkro_shortage_worker_token`: exactly the Edge `SHORTAGE_WORKER_TOKEN` value.

Then review/run `supabase/setup/shortage-notifications-cron.sql` manually as the
database owner. It enables pg_cron/pg_net if needed and schedules the named job
`sygkro-shortage-notifications` every minute. Credentials are loaded from Vault
at execution, not embedded in the cron command. This setup file is intentionally
separate from migrations to prevent accidental activation before configuration.

To pause sends, stop the scheduler (in-flight work may finish):

```sql
SELECT cron.unschedule('sygkro-shortage-notifications');
```

Re-run the setup file to reinstall/update the named schedule. The underlying
ledger and inventory application keep working when the scheduler is stopped.

## Testing shortage/recovery semantics

In an isolated project, set a product threshold to 10, then use the existing
inventory workflow to reach 12 units. Issue 3 and wait for a scan: one episode
and one message should appear. Issue 1 more and scan again: no second message.
Restock above 10 and wait for a scan; issue below 10 again and confirm a new
episode/notification. Repeat with another location and UOM to verify distinct
position identities. Never edit inventory_levels directly for tests.

Also verify resolved-before-send cancellation, concurrent worker invocations,
HTTP timeouts/retries with the same key, inactive products/locations, missing
configuration, unauthorized callers, and bounce/rejection handling.

`supabase/tests/shortage_notifications.sql` provides a **database integration
test for an isolated/local Supabase project only**. It uses actual ledger events
and RPCs, asserts uniqueness/leases/recovery/cancellation/frozen-body retries and
the expired-outcome guard, then rolls back fixture rows. It makes no HTTP calls;
identity sequences can advance. It was not run locally because PostgreSQL tools
are unavailable, and must not be run against shared/production data.

## Monitoring and unresolved outcomes

```sql
SELECT notification_id, episode_id, test_batch_id, recipient_user_id, recipient_email,
       status, send_attempts, provider_message_id,
       provider_status, delivery, last_error, next_attempt_at, updated_at
FROM public.shortage_notifications
ORDER BY created_at DESC
LIMIT 50;

SELECT jobid, status, start_time, end_time, return_message
FROM cron.job_run_details
WHERE jobid IN (SELECT jobid FROM cron.job WHERE jobname = 'sygkro-shortage-notifications')
ORDER BY start_time DESC LIMIT 20;

SELECT id, status_code, timed_out, error_msg, created
FROM net._http_response ORDER BY created DESC LIMIT 20;
```

Cron success alone only means pg_net queued an HTTP request: inspect HTTP and
notification outcomes too. A queue row marked `accepted` is not proof of delivery.
For `needs_review`, inspect Bird's message by saved ID or its exact reference
`sygkro-shortage/<notification UUID>`. Reconcile the existing send before taking
any operator action; never clear IDs, reset timestamps or assign a new key merely
to make a failed job run again. Rows/payloads can contain recipient addresses;
their read access is restricted to administrators.

## Local validation and files

```text
npm run lint
npm exec -- tsc -p tsconfig.notifications.json
npm test
node scripts/verify-phase1-ui.mjs
npm run build
```

The handler has its own strict TypeScript check because frontend TypeScript
excludes Deno functions. Node tests use mocked RPCs and HTTP: auth, malformed
requests, no eligible recipients, multiple recipients, revoked memberships,
acceptance versus delivery, retries, exact payload replay, concurrent invocations,
repeated test batches and per-recipient failures.
They do not certify deployed RLS, the SQL migration, DNS or actual email delivery.

Modified: `supabase/functions/send-bird-email/index.ts`, `supabase/config.toml`,
and the UI-preservation script (its obsolete prohibition on Bird backend edits
was removed; all frontend checks remain). Created: the handler, Edge env example,
shortage migration, cron activation SQL, rollback integration SQL, live-test
script, mocked tests, strict handler tsconfig, and this guide. Frontend source,
existing stock migrations, `.env`, dependencies and application roles are unchanged.

## Provider references

- [Bird sending email](https://bird.com/docs/guides/email/sending-email)
- [Bird idempotency and its retention window](https://bird.com/docs/guides/idempotency)
- [Bird message status/delivery counts](https://bird.com/docs/api/reference/get-email-message)
- [Supabase scheduled Edge Functions](https://supabase.com/docs/guides/functions/schedule-functions)
