# Server role

Apply `supabase/migrations/20261111000000_server_role.sql` manually in the intended
Supabase project's SQL Editor, or through your normal migration process. It has
not been executed automatically. The existing initial schema is required; no
historical migrations or RLS policies are changed.

Server can view inventory/history, receive/issue/return stock, record physical
counts and adjustments, and transfer stock between existing locations using
configured product UOMs. Product/location reference reads are required for these
screens and the security-invoker inventory view.

Server cannot create/edit/archive/delete products, configure/change units,
manage/delete categories, suppliers or locations, read/manage IAM, or read audit
logs. Stock quantities may change; the product's unit definition may not.
`products.write` is deliberately absent because it also authorizes unit changes.

After applying the migration, an administrator can assign **Server** through the
existing Users page. Its role selector loads roles from the database. Reload the
assigned user's session/inventory to pick up permissions; new accounts still
default to Guest. No user assignments are made by the migration.

Verify the hosted mapping with this read-only query:

```sql
SELECT r.role_code, r.role_name, rp.permission_code
FROM public.app_roles r
LEFT JOIN public.role_permissions rp USING (role_code)
WHERE r.role_code = 'server'
ORDER BY rp.permission_code;
```

Test with an isolated Server account: receipts, issues, zero/decimal counts and
transfers should persist. Direct API writes to products, units_of_measure,
categories, locations and app_users should be denied by the existing grants/RLS.
Product/unit editor URLs and IAM/settings/audit routes are denied in the frontend.
Local mocked tests do not constitute live RLS verification.
