import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

type RequestBody = {
  action: 'list' | 'create' | 'delete' | 'reset_password';
  email?: string;
  password?: string;
  userId?: string;
  name?: string;
  role?: 'owner' | 'staff';
};

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const response = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (request.method !== 'POST') return response({ error: 'Method not allowed.' }, 405);

  const authHeader = request.headers.get('Authorization');
  if (!authHeader?.startsWith('Bearer ')) return response({ error: 'Authentication is required.' }, 401);

  const url = Deno.env.get('SUPABASE_URL');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !serviceRoleKey) return response({ error: 'Server configuration is incomplete.' }, 500);

  const admin = createClient(url, serviceRoleKey, { auth: { autoRefreshToken: false, persistSession: false } });
  const accessToken = authHeader.slice('Bearer '.length);
  const { data: { user }, error: userError } = await admin.auth.getUser(accessToken);
  if (userError || !user) return response({ error: 'Your session is invalid or has expired.' }, 401);

  const { data: caller, error: callerError } = await admin
    .from('admin_users')
    .select('user_id,role')
    .eq('user_id', user.id)
    .maybeSingle();
  if (callerError || !caller) return response({ error: 'Administrator access is required.' }, 403);
  if (caller.role !== 'owner') return response({ error: 'Only the owner can manage administrator accounts.' }, 403);

  let body: RequestBody;
  try {
    body = await request.json();
  } catch {
    return response({ error: 'A JSON request body is required.' }, 400);
  }

  if (body.action === 'list') {
    const { data, error } = await admin.from('admin_users').select('user_id,email,name,role,created_at').order('email');
    return error ? response({ error: error.message }, 500) : response({ users: data });
  }

  if (body.action === 'create') {
    const email = body.email?.trim().toLowerCase();
    const password = body.password;
    if (!email || !/^\S+@\S+\.\S+$/.test(email)) return response({ error: 'A valid email address is required.' }, 400);
    if (!password || password.length < 8) return response({ error: 'Password must be at least 8 characters.' }, 400);

    const { data: created, error: createError } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { name: body.name?.trim() || email, role: body.role === 'owner' ? 'owner' : 'staff' },
    });
    if (createError || !created.user) return response({ error: createError?.message ?? 'Unable to create the account.' }, 400);

    const { error: profileError } = await admin.from('admin_users').insert({ user_id: created.user.id, email, name: body.name?.trim() || email, role: body.role === 'owner' ? 'owner' : 'staff' });
    if (profileError) {
      await admin.auth.admin.deleteUser(created.user.id);
      return response({ error: 'Unable to authorise the new administrator.' }, 500);
    }
    return response({ user: { user_id: created.user.id, email } }, 201);
  }

  if (body.action === 'delete') {
    if (!body.userId) return response({ error: 'An administrator ID is required.' }, 400);
    if (body.userId === user.id) return response({ error: 'You cannot remove your own administrator account.' }, 400);

    const { error } = await admin.auth.admin.deleteUser(body.userId);
    if (error) return response({ error: error.message }, 400);
    return response({ success: true });
  }

  if (body.action === 'reset_password') {
    if (!body.userId || !body.password || body.password.length < 8) return response({ error: 'User ID and a password of at least 8 characters are required.' }, 400);
    const { error } = await admin.auth.admin.updateUserById(body.userId, { password: body.password });
    return error ? response({ error: error.message }, 400) : response({ success: true });
  }

  return response({ error: 'Unsupported action.' }, 400);
});
