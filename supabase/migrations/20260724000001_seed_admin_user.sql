-- Diagnostic query - run this first to check the current state
SELECT 
  (SELECT id FROM auth.users WHERE email = 'admin@mdzocomputers.com') as auth_user_id,
  (SELECT user_id FROM public.admin_users WHERE email = 'admin@mdzocomputers.com') as admin_user_id;

-- If auth_user_id is NULL, the user doesn't exist in Auth
-- If admin_user_id is NULL, the user isn't in admin_users table

-- After checking, run this to add the user (if auth_user_id exists):
INSERT INTO public.admin_users (user_id, email)
SELECT id, 'admin@mdzocomputers.com'
FROM auth.users
WHERE email = 'admin@mdzocomputers.com'
ON CONFLICT (email) DO UPDATE SET user_id = excluded.user_id;
