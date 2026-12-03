# Bird inventory template audit and rollout

## Findings before changes

- `supabase/functions/send-bird-email/index.ts` configures `handler.ts`, the deployed worker. `index copy.ts` is an unused legacy SDK example; it is not imported by the entrypoint.
- Immutable inventory events maintain committed `inventory_levels.quantity_on_hand`. The optional minute cron calls the authenticated worker; `reconcile_shortages()` scans these balances. There is no shortage-specific inventory trigger: detection is scheduled, not synchronous with each transaction.
- Active products/locations qualify at `quantity_on_hand <= products.reorder_level`. This includes equality, unlike the requested strict `<` example. The existing inclusive rule is retained. Thresholds apply to each location/UOM position; summing different units would be incorrect.
- Reconciliation opens one episode per position and inserts one notification per episode and normalized mailbox. It resolves recovered/inactive positions, cancels unsent records, and can restore never-attempted cancelled records when eligibility returns.
- Recipients are active managers/admins joined to verified, unbanned Auth users. Cached application emails are ignored. Mailboxes are deduplicated, and every email has one To address. Project-wide routing is the existing policy; location assignments do not exist.
- Previously, requests used inline subject/text/HTML and contained one product's detection-time snapshot. Neither template slug nor configured API URL was read. This prevented a combined, dynamic template email.
- Existing regional Bird API calls use Bearer authentication, POST `/v1/email/messages`, and GET `/v1/email/messages/{id}`. Sender remains configured through `BIRD_FROM_EMAIL`; the documented production value is `alerts@mail.rufuslab.com`.
- Existing row leases, immutable raw request bytes, stable per-notification idempotency keys, key fingerprints, bounded retries, and provider-ID polling are retained. API acceptance does not imply delivery. Retryable HTTP errors/timeouts remain pending; permanent failures stop; uncertain outcomes require review. Diagnostic allowlisting avoids persisting credentials or arbitrary provider messages.
- Unique episode/mailbox rows prevent repeat notices during an open episode. Remaining duplicate risks include recovery/re-shortage between scans, manual resends of uncertain outcomes, and sending beyond Bird's idempotency retention window. The existing two-hour/six-attempt cutoff remains conservative.

## Official API compatibility

Verified against [Bird sending email](https://bird.com/docs/guides/email/sending-email) and [create-message reference](https://bird.com/docs/api/reference/create-email-message).
Stored templates use `template: { slug, parameters }`; omit inline subject, HTML and text. Arrays are native JSON values rendered with Liquid loops. Publish `inventory-shortage-alert` in the same workspace/region as the key. Keys need send and message-read permissions for delivery polling. Sender domain verification must match that workspace.

## Implementation and files

- `supabase/functions/send-bird-email/index.ts`: reads template, endpoint and dashboard settings.
- `supabase/functions/send-bird-email/handler.ts`: validates configuration and inventory; builds both arrays and array-derived counts in one template request; records malformed/oversized snapshots as `needs_review` without HTTP. It retains the existing inline administrative connectivity test and frozen legacy retries.
- `supabase/functions/send-bird-email/.env.example`: documents added settings.
- `supabase/migrations/20261116010000_bird_inventory_template.sql`: adds one nullable self-reference `batch_leader_id` and index, replaces claim/prepare/finish functions. A schema change is necessary to track which existing per-episode rows belong to one durable email without discarding their uniqueness or outcomes. No rows or existing columns are removed; RLS and service-role function grants remain in force.
- `tests/shortage-notifications.test.mjs`: mocked template/data/configuration coverage plus existing authorization, failure, polling and replay regressions.
- `supabase/tests/bird_inventory_template.sql`: rollback-only database integration fixture for grouping, retry bytes, failure, acceptance, delivery and deduplication.
- This report and `docs/shortage-notifications.md`: audit and rollout guidance.

Claims serialize their short database transaction and group currently valid, never-attempted pending rows for the same eligible user/mailbox. Only the leader is sent/polled. Every episode row remains present; member statuses, counters and errors follow the leader. Provider ID is stored only on the leader because the existing column is unique. Join `member.batch_leader_id = leader.notification_id` to find a member's provider ID. Status requests using a member ID expose its copied state; use the leader ID to process/poll the batch.

The batch snapshot reads current committed balances when claimed, rather than stale detection quantities. Names include location and UOM. Repeated product names at different positions are intentional separate positions; each position is included once. No unit conversions or unsafe quantity sums are introduced. Out of stock is `<= 0`; low stock is positive and `<= reorder_level`. Counts count positions, not unique catalogue products. Manager name comes from `app_users.display_name`, with `Manager` fallback. Categories are disjoint and empty categories are `[]`.

Changes after the claim are not represented in that snapshot. As before, the leader's episode and recipient are revalidated before each POST; first-attempt payloads are then frozen. Once a request may have reached Bird, do not rebuild it from current inventory. Existing attempted or accepted jobs are not regrouped. A new shortage arriving after a batch is claimed forms a later notification, while already notified open episodes stay deduplicated.

## Local validation

- Full Node suite: 80 tests passed; all Bird calls mocked, no real emails.
- Application `npm.cmd run lint`: passed.
- Edge handler standalone TypeScript check: passed (command below). Application tsconfig excludes Edge Functions.
- PostgreSQL fixtures, Deno entrypoint dependency resolution, and live Bird template rendering/delivery: not executed. Deno, Supabase CLI, psql and Docker were not available on PATH. Node mocks do not verify PostgreSQL concurrency or function execution.

```powershell
cd C:\Users\josea\OneDrive\Desktop\Sygkro\sygkro\webapp
npm.cmd test
npm.cmd run lint
node_modules/.bin/tsc.cmd --ignoreConfig --noEmit --target ES2022 --module ESNext --moduleResolution bundler --lib ES2022,DOM --skipLibCheck supabase/functions/send-bird-email/handler.ts
```

## Deployment steps (not executed)

1. Pause the existing shortage cron and let active worker leases finish before migrating. Inspect pending/processing/accepted rows; reconcile uncertain legacy sends before changing keys or workspace. Preserve frozen requests.
2. In an isolated Supabase database with the existing schema and prerequisite `done_*.sql` migrations already applied, apply the new SQL and run both rollback fixtures. Use a direct/session database connection and psql with stop-on-error:

```powershell
psql "$env:LOCAL_DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/migrations/20261116010000_bird_inventory_template.sql
psql "$env:LOCAL_DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/shortage_notifications.sql
psql "$env:LOCAL_DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/bird_inventory_template.sql
deno check supabase/functions/send-bird-email/index.ts
```

3. Review the published Bird template. It must use all seven parameters: `manager_name`, `out_of_stock_count`, `low_stock_count`, `total_shortages`, `out_of_stock_items`, `low_stock_items`, `dashboard_url`. Each item has `name`, `quantity`, `reorder_level`. Escape names and manager values in Liquid (for example `{{ item.name | escape }}`), and quote/escape the dashboard URL attribute. Test empty categories and both arrays using Bird's preview tools without sending.
4. Inspect existing Supabase secret **names**; do not print secret values. Retain the already configured API key, sender and worker token. Set/verify `BIRD_TEMPLATE_SLUG=inventory-shortage-alert`. `BIRD_API_URL` accepts the regional origin or complete `/v1/email/messages` endpoint, matching the key region. If omitted, regional inference remains supported. Add `SHORTAGE_DASHBOARD_URL` with the real HTTPS application dashboard URL; it cannot be inferred from the Supabase project URL.

```powershell
supabase secrets list --project-ref YOUR_PROJECT_REF
supabase secrets set --project-ref YOUR_PROJECT_REF BIRD_TEMPLATE_SLUG=inventory-shortage-alert SHORTAGE_DASHBOARD_URL=https://YOUR_APPLICATION_HOST/
```

5. After local SQL checks pass, apply the reviewed migration to the intended database, then deploy only this Edge Function:

```powershell
psql "$env:PRODUCTION_DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/migrations/20261116010000_bird_inventory_template.sql
supabase functions deploy send-bird-email --project-ref YOUR_PROJECT_REF
```

Repository caveat: prerequisite migrations are named `done_...`, rather than normal timestamped Supabase migration filenames. Do not blindly run `supabase db push`, rename old files, or replay the initial schema against production. Confirm existing migration state first. The new migration is applied once; its additive DDL deliberately fails if replayed.

6. Obtain explicit authorization before any live email test. The existing `action=test` sends a real inline connectivity email to all eligible recipients; it does **not** verify the stored template. A controlled shortage batch is needed to verify the combined template, followed by polling to confirmed delivery. Only then resume the existing cron. For first activation, follow `supabase/setup/shortage-notifications-cron.sql` and the existing Vault setup instructions.

## Remaining production gates and limits

- Execute database fixtures and concurrency checks locally before production; SQL is not claimed runtime-verified here.
- Verify the actual dashboard URL, published Liquid template, workspace sender verification, regional endpoint and key permissions. The configured remote secrets/template were not inspected.
- Very large batches over the conservative 16,000-byte parameter limit require review; no silent truncation or unsolicited split emails occur.
- Run staging tests for role removal/recovery during a grouped send and multiple concurrent workers. Batch recovery releases never-attempted members if leader preparation is cancelled; uncertain members require review.
- No deployment, production email, schema application or end-to-end delivery was performed.
