-- Compatibility for the original account created before the in-app admin
-- management flow. This does not set or expose its password.
INSERT INTO public.admin_users (user_id, email, name, role)
SELECT id, lower(email), 'Business Owner', 'owner'
FROM auth.users
WHERE lower(email) = 'admin@mdzocomputers.com'
ON CONFLICT (user_id) DO UPDATE
SET email = EXCLUDED.email,
    name = CASE WHEN public.admin_users.name = 'Administrator' THEN EXCLUDED.name ELSE public.admin_users.name END,
    role = 'owner';
