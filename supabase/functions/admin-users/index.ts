// Owner-only management of administrator accounts.
//
// Security model:
// * Only requests from origins in ALLOWED_ORIGINS get CORS access.
// * The caller's JWT is verified with Supabase Auth, then checked against
//   admin_users (role = owner). MFA (aal2) is required, and a recent MFA check
//   is required for every change, unless MFA has been switched off with the
//   break-glass setting in private.security_config.
// * Only accounts listed in admin_users can be reset or deleted: customer
//   (member) accounts can never be taken over through this function.
// * Every change is written to the audit log.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { z } from 'npm:zod@3';

const ALLOWED_ORIGINS = (Deno.env.get('ALLOWED_ORIGINS') ?? '')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

function corsHeaders(origin: string | null): Record<string, string> {
  const headers: Record<string, string> = {
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Max-Age': '600',
    Vary: 'Origin',
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'no-store',
  };
  if (origin && ALLOWED_ORIGINS.includes(origin)) headers['Access-Control-Allow-Origin'] = origin;
  return headers;
}

const STRONG_PASSWORD = /^(?=.*[A-Za-z])(?=.*\d).{12,72}$/;
const PASSWORD_RULE = 'Password must be 12–72 characters and include letters and numbers.';

const Body = z.discriminatedUnion('action', [
  z.object({ action: z.literal('list') }),
  z.object({
    action: z.literal('create'),
    email: z.string().trim().toLowerCase().email().max(254),
    password: z.string().regex(STRONG_PASSWORD, PASSWORD_RULE),
    name: z.string().trim().max(80).optional(),
    role: z.enum(['owner', 'staff']).default('staff'),
  }),
  z.object({ action: z.literal('delete'), userId: z.string().uuid() }),
  z.object({
    action: z.literal('reset_password'),
    userId: z.string().uuid(),
    password: z.string().regex(STRONG_PASSWORD, PASSWORD_RULE),
  }),
]);

function decodeClaims(token: string): Record<string, unknown> {
  try {
    const payload = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    return JSON.parse(atob(payload.padEnd(payload.length + ((4 - (payload.length % 4)) % 4), '=')));
  } catch {
    return {};
  }
}

function hasRecentMfa(claims: Record<string, unknown>, minutes: number): boolean {
  const amr = Array.isArray(claims.amr) ? claims.amr : [];
  const cutoff = Math.floor(Date.now() / 1000) - minutes * 60;
  return amr.some((entry: { method?: string; timestamp?: number }) =>
    ['totp', 'mfa/totp', 'phone', 'mfa/phone', 'webauthn', 'mfa/webauthn'].includes(String(entry?.method))
    && Number(entry?.timestamp) >= cutoff);
}

Deno.serve(async (request) => {
  const origin = request.headers.get('Origin');
  const cors = corsHeaders(origin);
  const respond = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (request.method !== 'POST') return respond({ error: 'Method not allowed.' }, 405);
  if (origin && !ALLOWED_ORIGINS.includes(origin)) return respond({ error: 'Origin not allowed.' }, 403);
  if (Number(request.headers.get('content-length') ?? 0) > 10_000) return respond({ error: 'Request too large.' }, 413);

  const authHeader = request.headers.get('Authorization');
  if (!authHeader?.startsWith('Bearer ')) return respond({ error: 'Authentication is required.' }, 401);

  const url = Deno.env.get('SUPABASE_URL');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !serviceRoleKey) return respond({ error: 'Server configuration is incomplete.' }, 500);

  const admin = createClient(url, serviceRoleKey, { auth: { autoRefreshToken: false, persistSession: false } });
  const accessToken = authHeader.slice('Bearer '.length);
  // Verifies the signature and expiry with Supabase Auth.
  const { data: { user }, error: userError } = await admin.auth.getUser(accessToken);
  if (userError || !user) return respond({ error: 'Your session is invalid or has expired.' }, 401);
  const claims = decodeClaims(accessToken);

  const audit = (action: string, resourceId: string | null, details: Record<string, unknown>, severity = 'critical', result = 'success') =>
    admin.from('audit_log').insert({
      actor_id: user.id,
      actor_email: user.email ?? null,
      actor_role: 'owner',
      action,
      resource_type: 'admin_user',
      resource_id: resourceId,
      details,
      severity,
      result,
    });

  const { data: caller } = await admin.from('admin_users').select('user_id,role').eq('user_id', user.id).maybeSingle();
  if (!caller || caller.role !== 'owner') {
    if (caller) await audit('staff_management_denied', null, { reason: 'not owner' }, 'warning', 'denied');
    return respond({ error: 'Only the owner can manage administrator accounts.' }, 403);
  }

  const { data: security } = await admin.rpc('security_settings');
  const requireMfa = security?.require_admin_mfa !== false;
  const reauthMinutes = Number(security?.sensitive_reauth_minutes ?? 15);
  if (requireMfa && claims.aal !== 'aal2') {
    return respond({ error: 'Sign in with your authenticator code first.' }, 403);
  }

  let body: z.infer<typeof Body>;
  try {
    body = Body.parse(await request.json());
  } catch (error) {
    const message = error instanceof z.ZodError ? error.issues[0]?.message : null;
    return respond({ error: message || 'Invalid request.' }, 400);
  }

  if (body.action === 'list') {
    const { data, error } = await admin.from('admin_users').select('user_id,email,name,role,created_at').order('email');
    return error ? respond({ error: 'Could not load administrators.' }, 500) : respond({ users: data });
  }

  // Every change needs an authenticator code from the last few minutes.
  if (requireMfa && !hasRecentMfa(claims, reauthMinutes)) {
    return respond({ error: 'REAUTH_REQUIRED: Confirm with your authenticator code.' }, 401);
  }

  if (body.action === 'create') {
    const name = body.name || body.email;
    const { data: created, error: createError } = await admin.auth.admin.createUser({
      email: body.email,
      password: body.password,
      email_confirm: true,
      // Role is NOT stored in user metadata (users can edit their own metadata).
      user_metadata: { name },
    });
    if (createError || !created.user) {
      await audit('staff_account_create_failed', null, { email: body.email }, 'warning', 'failed');
      return respond({ error: /already/i.test(createError?.message ?? '') ? 'An account with this email already exists.' : 'Unable to create the account.' }, 400);
    }
    const { error: profileError } = await admin.from('admin_users').insert({ user_id: created.user.id, email: body.email, name, role: body.role });
    if (profileError) {
      await admin.auth.admin.deleteUser(created.user.id);
      return respond({ error: 'Unable to authorise the new administrator.' }, 500);
    }
    // The database trigger also records staff_account_created.
    return respond({ user: { user_id: created.user.id, email: body.email } }, 201);
  }

  // delete / reset_password: target must be an administrator, never a customer.
  if (body.userId === user.id) {
    return respond({ error: 'You cannot do this to your own account here.' }, 400);
  }
  const { data: target } = await admin.from('admin_users').select('user_id,email,role').eq('user_id', body.userId).maybeSingle();
  if (!target) return respond({ error: 'Administrator not found.' }, 404);

  if (body.action === 'delete') {
    // Removing the admin_users row first revokes database access at once
    // (the trigger refuses if this would leave the store without an owner).
    const { error: revokeError } = await admin.from('admin_users').delete().eq('user_id', target.user_id);
    if (revokeError) return respond({ error: /owner/i.test(revokeError.message) ? 'The store must keep at least one owner.' : 'Unable to remove the administrator.' }, 400);
    const { error } = await admin.auth.admin.deleteUser(target.user_id);
    if (error) return respond({ error: 'Access was revoked, but the login could not be deleted. Try again.' }, 500);
    return respond({ success: true });
  }

  // reset_password
  const { error } = await admin.auth.admin.updateUserById(target.user_id, { password: body.password });
  if (error) return respond({ error: 'Unable to reset the password.' }, 400);
  // End the account's existing sessions so the old password stops working everywhere.
  await admin.rpc('revoke_user_sessions', { p_user_id: target.user_id });
  await audit('staff_password_reset', target.user_id, { email: target.email });
  return respond({ success: true });
});
