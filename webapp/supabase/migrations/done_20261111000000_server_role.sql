-- Stock-only application role. Existing RLS remains the authorization boundary.
BEGIN;
INSERT INTO public.app_roles(role_code, role_name, role_rank, description)
VALUES ('server', 'Server', 25,
  'View inventory/history and record stock movements, counts and transfers. No product, unit, location or IAM management.')
ON CONFLICT (role_code) DO UPDATE SET
  role_name = EXCLUDED.role_name,
  role_rank = EXCLUDED.role_rank,
  description = EXCLUDED.description;

-- Ensure this role stays stock-only if a server mapping already exists.
DELETE FROM public.role_permissions
WHERE role_code = 'server' AND permission_code NOT IN (
  'inventory.read', 'inventory.history', 'inventory.count',
  'inventory.receive', 'inventory.issue', 'inventory.adjust', 'inventory.transfer',
  'products.read', 'locations.read'
);
INSERT INTO public.role_permissions(role_code, permission_code) VALUES
  ('server', 'inventory.read'),
  ('server', 'inventory.history'),
  ('server', 'inventory.count'),
  ('server', 'inventory.receive'),
  ('server', 'inventory.issue'),
  ('server', 'inventory.adjust'),
  ('server', 'inventory.transfer'),
  ('server', 'products.read'),
  ('server', 'locations.read')
ON CONFLICT DO NOTHING;
COMMIT;
