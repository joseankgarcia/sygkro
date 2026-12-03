# Administrator user management

The existing migration already provides `app_users`, `app_roles`,
`role_permissions`, `current_user_access`, IAM RLS, account audit triggers, and
the final-active-administrator guard. This change requires no database migration.
Keep those policies and triggers enabled. The database's roles are `admin`,
`manager`, and `guest`; the frontend recognizes `guest` as read-only.

## Deploy

Run from the repository root, replacing `YOUR_PROJECT_REF` with the Supabase
project reference used by the frontend:

```powershell
cd webapp
npx supabase login
npx supabase link --project-ref YOUR_PROJECT_REF
npx supabase functions deploy admin-users --project-ref YOUR_PROJECT_REF
```

The function uses the Supabase-hosted runtime's automatically supplied
`SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY`. Do not copy
the service-role key into Vercel or any `VITE_*` variable. The browser still needs
only `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` (or the legacy public
`VITE_SUPABASE_ANON_KEY`). Rebuild/deploy the frontend using its existing process.
There are no additional frontend variables or Vercel configuration changes.

`supabase/config.toml` disables the legacy gateway JWT check for this function.
The handler itself requires a bearer access token and validates it with Supabase
Auth `getUser()` on every request. This also supports projects using asymmetric
JWT signing keys. Do not remove the handler's authentication or permission checks.

Every action reads the caller's **current** `current_user_access` record and
requires an active account with `iam.read`. Updates additionally require
`iam.manage`. A caller-scoped public client performs application reads/writes,
preserving RLS, audit actor attribution, role timestamps, and the final-admin
trigger. Only Auth metadata reads use the separate server-only privileged client.
Application status is enforced by the existing application RLS model; disabling
an account does not delete its Auth identity or change the role hierarchy.

If the function is not deployed or Auth metadata retrieval fails, the interface
shows an actionable error. It does not substitute demo records or login dates.

## Data and pagination

`POST /functions/v1/admin-users` accepts a JSON body and the signed-in user's
`Authorization: Bearer <access_token>` header, plus the project's public `apikey`
header. The frontend uses `supabase.functions.invoke` to supply these headers.

- `{ "action": "list", "page": 1 }` returns up to 25 application users and an
  exact total. Optional filters: `search`, `role`, `status` (`active`/`disabled`),
  `createdAfter`, and `roleUpdatedAfter` (`YYYY-MM-DD`, inclusive UTC midnight).
  Sort using `sort`: `display_name`, `email`, `role_code`, `is_active`,
  `created_at`, or `role_updated_at`; set `ascending: true` for ascending order.
  A UUID secondary sort keeps pagination stable for equal sort values.
- `{ "action": "detail", "userId": "<uuid>" }` returns the account and latest
  50 account audit entries if the caller also has `audit.read`.
- `{ "action": "update", "userId": "<uuid>", "role": "guest", "isActive": false }`
  updates either or both allowlisted fields. Role values must exist in
  `public.app_roles`. Caller identity and permissions are never taken from the
  request body. Database rejections are returned to the UI without optimistic
  local role or status changes.

Auth identities are joined to application records by UUID, never by email.
Only account creation, last sign-in, email-confirmation timestamps, and provider
names are returned from Auth. Raw metadata, identities, tokens, and credentials
are excluded. Responses use `Cache-Control: no-store`.

Displayed timestamps use the browser's local timezone. A missing last sign-in
on an existing Auth account shows **Never**; a missing Auth record shows
**Unavailable**. Role update dates are never substituted with account update
dates. No reliable last-activity field exists in the current schema, so details
show **Unavailable**. Directory ordering and date filters use application fields;
Auth metadata is fetched only for the current page.

## Validation

```powershell
npm test
npm run lint
npm run build
```

Automated tests cover the real handler with mocked Supabase clients: invalid
sessions, disabled accounts, forged caller fields, manager/guest denial,
read/manage separation, metadata allowlisting and UUID joins, paging/filtering,
audit scope, and final-admin error handling. Rendering tests cover direct route
guards and guest inventory controls. Store tests check Auth sign-out/error
propagation, absence of impersonation actions, and self-only account queries.
They do not substitute for verifying deployed RLS and triggers against real
authenticated sessions.

After deployment, use separate test accounts to verify:

1. An active admin can search all registered application accounts, inspect real
   last-sign-in timestamps, filter/sort/page, and view account audit entries.
2. Role/status edits persist after refresh and appear in audit history. Attempt
   to disable/demote the final active admin; the database must reject it.
3. Manager and guest sessions cannot open `/dashboard/users`, settings, or audit
   routes, and their direct `admin-users` requests receive 403. Direct REST
   `app_users` reads expose only their own active record; updates are denied.
4. A disabled application account cannot load inventory or call this function,
   including using an existing Auth session.
5. Sign Out / Switch Account clears account state and the persisted Supabase
   session, navigates to login, and requires credentials for the next account.
   Browser Back must not restore access to the previous account.
6. Inventory still loads for active admin/manager/guest sessions, with guest
   mutation controls hidden and mutation attempts denied.

The pre-existing inventory write compatibility layer remains in-memory; this
change only makes IAM edits persistent. Inventory schema, event triggers,
existing migrations, and deployment configuration are unchanged.
