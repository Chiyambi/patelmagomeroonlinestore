// Database security tests: runs every migration in an in-memory Postgres (PGlite)
// with stand-ins for Supabase's auth/storage schemas, then tries what visitors,
// customers, staff and the owner should and should not be able to do.
// Usage: npm run test:security
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
const db = new PGlite();
await db.exec(`
CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN;
GRANT USAGE ON SCHEMA public TO anon, authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO anon, authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO anon, authenticated;
CREATE SCHEMA auth;
CREATE TABLE auth.users (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), email text, raw_user_meta_data jsonb);
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(nullif(current_setting('request.jwt.claims', true), '')::jsonb->>'sub', '')::uuid $$;
GRANT USAGE ON SCHEMA auth TO anon, authenticated; GRANT EXECUTE ON FUNCTION auth.uid() TO anon, authenticated;
CREATE SCHEMA storage;
CREATE TABLE storage.buckets (id text PRIMARY KEY, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
CREATE TABLE storage.objects (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), bucket_id text, name text);
ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
GRANT USAGE ON SCHEMA storage TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON storage.objects TO anon, authenticated;
CREATE PUBLICATION supabase_realtime;`);
try {
  await db.exec(readFileSync(process.argv[2], 'utf8'));
  await db.exec(readFileSync(process.argv[3], 'utf8'));
} catch (e) { console.log('SETUP ERROR:', e.message, e.where || ''); process.exit(1); }
console.log('SETUP OK (ran twice)');
let pass = 0, fail = 0;
const t = async (label, sql, expect) => {
  let out;
  try { const r = await db.query(sql); out = { ok: true, rows: r.rows }; } catch (e) { out = { ok: false, err: e.message }; }
  const good = expect(out);
  good ? pass++ : fail++;
  console.log(good ? 'PASS' : 'FAIL', label, '->', out.ok ? JSON.stringify(out.rows).slice(0, 160) : 'ERROR: ' + out.err);
  return out;
};
const ok = (o) => o.ok, err = (o) => !o.ok, empty = (o) => o.ok && o.rows.length === 0;
const errLike = (re) => (o) => !o.ok && re.test(o.err);
const now = Math.floor(Date.now() / 1000);
const as = async (role, claims = {}, ip = '1.1.1.1') => db.exec(`RESET ROLE; SELECT set_config('request.jwt.claims', '${JSON.stringify(claims)}', false); SELECT set_config('request.headers', '${JSON.stringify({ 'cf-connecting-ip': ip })}', false); SET ROLE ${role};`);
const OWNER = '11111111-1111-1111-1111-111111111111', STAFF = '22222222-2222-2222-2222-222222222222';
const MEMBER = 'aaaaaaaa-0000-0000-0000-000000000001';
const ownerMfa = { sub: OWNER, aal: 'aal2', amr: [{ method: 'password', timestamp: now - 100 }, { method: 'totp', timestamp: now - 60 }] };
const ownerOldMfa = { sub: OWNER, aal: 'aal2', amr: [{ method: 'totp', timestamp: now - 3600 }] };
const ownerNoMfa = { sub: OWNER, aal: 'aal1', amr: [{ method: 'password', timestamp: now }] };
const staffMfa = { sub: STAFF, aal: 'aal2', amr: [{ method: 'totp', timestamp: now - 30 }] };

await db.exec(`

INSERT INTO auth.users (id,email) VALUES ('${OWNER}','owner@x.com'),('${STAFF}','staff@x.com');
INSERT INTO auth.users (id,email,raw_user_meta_data) VALUES ('${MEMBER}','m@x.com','{"account_type":"member","full_name":"Alice Banda"}');
INSERT INTO public.admin_users (user_id,email,name,role) VALUES ('${OWNER}','owner@x.com','Owner','owner'),('${STAFF}','staff@x.com','Staff','staff');
UPDATE public.store_settings SET settings = jsonb_set(settings, '{paymentMethods}', '[{"id":"airtel","label":"Airtel Money","accountNumber":"0999000111","accountName":"Patel","enabled":true},{"id":"mpamba","label":"Mpamba","accountNumber":"","enabled":true}]');
INSERT INTO public.products (id,name,brand,price,stock_quantity,"stockQuantity",is_active) VALUES ('p1','Impact Stemcells','ImpactLife',45000,3,3,true),('p2','Herbal Tea','Patel',5000,10,10,true);
INSERT INTO storage.objects (bucket_id,name) VALUES ('payment-proofs','payments/00000000-0000-4000-8000-000000000001.jpg'),('payment-proofs','payments/00000000-0000-4000-8000-000000000002.png'),('payment-proofs','payments/00000000-0000-4000-8000-000000000003.png');`);
const code = (await db.query(`SELECT referral_code FROM public.members`)).rows[0].referral_code;
await t('bucket payment-proofs is private now', `SELECT public FROM storage.buckets WHERE id='payment-proofs'`, (o) => o.rows[0].public === false);

console.log('\n== Visitor (anon) ==');
await as('anon');
await t('anon reads orders', `SELECT * FROM public.orders`, (o) => err(o) || empty(o));
await t('anon inserts order directly', `INSERT INTO public.orders (id,"customerName",product,total,status) VALUES ('x','x','x',1,'Paid')`, err);
await t('anon reads payment proofs', `SELECT name FROM storage.objects WHERE bucket_id='payment-proofs'`, empty);
await t('anon reads stock_history', `SELECT * FROM public.stock_history`, (o) => err(o) || empty(o));
await t('anon reads audit_log', `SELECT * FROM public.audit_log`, (o) => err(o) || empty(o));
await t('anon reads admin_users', `SELECT * FROM public.admin_users`, (o) => err(o) || empty(o));
await t('anon reads members', `SELECT * FROM public.members`, (o) => err(o) || empty(o));
await t('anon updates product price', `UPDATE public.products SET price=1 WHERE id='p1' RETURNING id`, (o) => err(o) || empty(o));
await t('anon calls decrement_stock (removed)', `SELECT public.decrement_stock('p1', 3)`, err);
await t('anon calls set_stock_level', `SELECT public.set_stock_level('p1', 0)`, err);
await t('anon calls review_order', `SELECT public.review_order('x','approve')`, err);
await t('anon reads private schema', `SELECT * FROM private.security_config`, err);
await t('anon changes settings', `UPDATE public.store_settings SET settings='{}' RETURNING id`, (o) => err(o) || empty(o));
await t('anon upload proof with bad name', `INSERT INTO storage.objects (bucket_id,name) VALUES ('payment-proofs','payments/../../evil.html')`, err);
await t('anon upload proof good name', `INSERT INTO storage.objects (bucket_id,name) VALUES ('payment-proofs','payments/00000000-0000-4000-8000-0000000000aa.pdf')`, ok);
await t('anon overwrite proof (no update policy)', `UPDATE storage.objects SET name='payments/x' WHERE bucket_id='payment-proofs' RETURNING id`, empty);
await t('anon delete proof', `DELETE FROM storage.objects WHERE bucket_id='payment-proofs' RETURNING id`, empty);
await t('anon upload product image', `INSERT INTO storage.objects (bucket_id,name) VALUES ('product-images','evil.png')`, err);
await t('anon direct testimony insert', `INSERT INTO public.testimonies (name,message) VALUES ('x','yyyyyyyyyyyy')`, err);
await t('anon submit_testimony', `SELECT public.submit_testimony('Chikondi','Feeling more energetic lately', 5)`, ok);
await t('anon sees unapproved testimony', `SELECT * FROM public.testimonies WHERE NOT is_approved`, empty);

const items = (arr) => `'${JSON.stringify(arr)}'::jsonb`;
const P1 = 'payments/00000000-0000-4000-8000-000000000001.jpg', P2 = 'payments/00000000-0000-4000-8000-000000000002.png', P3 = 'payments/00000000-0000-4000-8000-000000000003.png';
await t('place_order: price from DB (client sends no price)', `SELECT public.place_order(${items([{ product_id: 'p1', quantity: 2, unit_price: 1 }])}, 'Chikondi Phiri', '0999 123 456', 'Blantyre', 'airtel', 'TX ABC123', '${P1}', '${code}') AS r`,
  (o) => o.ok && Number(o.rows[0].r.total) === 90000 && o.rows[0].r.status === 'Pending Verification');
await t('place_order: reused transaction id', `SELECT public.place_order(${items([{ product_id: 'p2', quantity: 1 }])}, 'Bob B', '0888123456', 'Zomba', 'airtel', 'txabc123', '${P2}')`, errLike(/already been used/));
await t('place_order: reused proof file', `SELECT public.place_order(${items([{ product_id: 'p2', quantity: 1 }])}, 'Bob B', '0888123456', 'Zomba', 'airtel', 'TX999', '${P1}')`, errLike(/already attached/));
await t('place_order: proof that was never uploaded', `SELECT public.place_order(${items([{ product_id: 'p2', quantity: 1 }])}, 'Bob B', '0888123456', 'Zomba', 'airtel', 'TX998', 'payments/00000000-0000-4000-8000-00000000ffff.png')`, errLike(/Upload your proof/));
await t('place_order: more than stock', `SELECT public.place_order(${items([{ product_id: 'p1', quantity: 9 }])}, 'Bob B', '0888123456', 'Zomba', 'airtel', 'TX997', '${P2}')`, errLike(/Only 3/));
await t('place_order: negative quantity', `SELECT public.place_order(${items([{ product_id: 'p2', quantity: -5 }])}, 'Bob B', '0888123456', 'Zomba', 'airtel', 'TX996', '${P2}')`, err);
await t('place_order: unconfigured method', `SELECT public.place_order(${items([{ product_id: 'p2', quantity: 1 }])}, 'Bob B', '0888123456', 'Zomba', 'mpamba', 'TX995', '${P2}')`, errLike(/not available/));
await t('place_order: SQL injection in name stored as text', `SELECT public.place_order(${items([{ product_id: 'p2', quantity: 1 }])}, 'x''); DROP TABLE public.orders;--', '0888123456', 'Zomba', 'airtel', 'TX994', '${P2}') AS r`, ok);
await t('orders table still exists', `SELECT 1 FROM pg_tables WHERE tablename='orders'`, (o) => o.rows.length === 1);
await t('referral lookup works', `SELECT public.lookup_referral_code('${code}') AS n`, (o) => o.ok && o.rows[0].n === 'Alice');

console.log('\n== Rate limits ==');
await as('anon', {}, '9.9.9.9');
let last;
for (let i = 0; i < 6; i++) last = await db.query(`SELECT public.submit_testimony('Spam ${i}','spam message number ${i}', 5)`).then(() => 'ok', (e) => e.message);
await t('6th testimony in an hour from one IP blocked', `SELECT '${last.replace(/'/g, "''")}' AS r`, (o) => /Too many/.test(o.rows[0].r));
await as('anon', {}, '8.8.8.8');
await t('other IP unaffected', `SELECT public.submit_testimony('Real person','A genuine message here', 4)`, ok);

console.log('\n== Member (customer) ==');
await as('authenticated', { sub: MEMBER, aal: 'aal1' });
await t('member reads orders table', `SELECT * FROM public.orders`, empty);
await t('member updates order to Paid', `UPDATE public.orders SET status='Paid' RETURNING id`, err);
await t('member approves order via RPC', `SELECT public.review_order((SELECT 'x'), 'approve')`, errLike(/Administrator/));
await t('member changes own referral code', `UPDATE public.members SET referral_code='HACKED1' WHERE user_id=auth.uid()`, err);
await t('member inserts self into admin_users', `INSERT INTO public.admin_users (user_id,email,role) VALUES ('${MEMBER}','m@x.com','owner')`, err);
await t('member is_admin()', `SELECT public.is_admin() AS a`, (o) => o.rows[0].a === false);
await t('member admin_status', `SELECT public.admin_status() AS s`, (o) => o.rows[0].s.is_admin_account === false);
await t('member log_admin_event', `SELECT public.log_admin_event('export_csv')`, err);

console.log('\n== Staff without MFA (aal1) ==');
await as('authenticated', { sub: STAFF, aal: 'aal1' });
await t('staff aal1 is_admin() false', `SELECT public.is_admin() AS a`, (o) => o.rows[0].a === false);
await t('staff aal1 admin_status says MFA needed', `SELECT public.admin_status() AS s`, (o) => o.rows[0].s.is_admin_account && !o.rows[0].s.has_access);
await t('staff aal1 reads orders', `SELECT * FROM public.orders`, empty);
await t('staff aal1 reads proofs', `SELECT * FROM storage.objects WHERE bucket_id='payment-proofs'`, empty);

console.log('\n== Staff with MFA ==');
await as('authenticated', staffMfa);
const ord = (await db.query(`SELECT id FROM public.orders WHERE "customerName"='Chikondi Phiri'`)).rows[0]?.id;
await t('staff reads orders', `SELECT id, total, referrer_id IS NOT NULL AS credited FROM public.orders ORDER BY id`, (o) => o.ok && o.rows.length === 2);
await t('staff reads proofs', `SELECT name FROM storage.objects WHERE bucket_id='payment-proofs'`, (o) => o.ok && o.rows.length >= 3);
await t('staff direct stock update blocked', `UPDATE public.products SET stock_quantity=100 WHERE id='p1'`, errLike(/Stock can only be changed/));
await t('staff edits description (allowed)', `UPDATE public.products SET description='New text' WHERE id='p1' RETURNING id`, (o) => o.ok && o.rows.length === 1);
await t('staff direct order update blocked', `UPDATE public.orders SET status='Paid'`, err);
await t('staff approves order', `SELECT (public.review_order('${ord}','approve'))->>'status' AS s`, (o) => o.ok && o.rows[0].s === 'Paid');
await t('stock decremented by 2', `SELECT stock_quantity FROM public.products WHERE id='p1'`, (o) => o.rows[0].stock_quantity === 1);
await t('approve again (idempotent: refused)', `SELECT public.review_order('${ord}','approve')`, errLike(/already Paid/));
await t('stock unchanged after duplicate approval', `SELECT stock_quantity FROM public.products WHERE id='p1'`, (o) => o.rows[0].stock_quantity === 1);
await t('in-store sale more than stock', `SELECT public.record_in_store_sale('p1', 5, 45000)`, errLike(/Not enough stock/));
await t('stock unchanged after failed sale (atomic)', `SELECT stock_quantity FROM public.products WHERE id='p1'`, (o) => o.rows[0].stock_quantity === 1);
await t('no orphan order after failed sale', `SELECT count(*)::int AS c FROM public.orders WHERE source='in_store'`, (o) => o.rows[0].c === 0);
await t('in-store sale ok (records staff)', `SELECT (r->>'created_by') = '${STAFF}' AS mine FROM (SELECT public.record_in_store_sale('p2', 2, 4500, 'Walk-in', '${code}') AS r) x`, (o) => o.ok && o.rows[0].mine);
await t('stock_history has actor + order', `SELECT reason, actor_id IS NOT NULL AS actor, order_id IS NOT NULL AS ord FROM public.stock_history ORDER BY id`, (o) => o.ok && o.rows.every((r) => r.actor && r.ord));
await t('staff set_stock_level with stale expected', `SELECT public.set_stock_level('p2', 50, 10)`, errLike(/changed to 8/));
await t('staff set_stock_level ok', `SELECT public.set_stock_level('p2', 50, 8) AS s`, (o) => o.ok && o.rows[0].s === 50);
await t('staff set negative stock', `SELECT public.set_stock_level('p2', -1)`, err);
await t('staff cancels paid order -> stock restored', `SELECT (public.cancel_order('${ord}'))->>'status' AS s`, (o) => o.ok && o.rows[0].s === 'Cancelled');
await t('stock back to 3', `SELECT stock_quantity FROM public.products WHERE id='p1'`, (o) => o.rows[0].stock_quantity === 3);
await t('cancel twice refused', `SELECT public.cancel_order('${ord}')`, errLike(/already Cancelled/));
await t('staff deletes order (owner only)', `SELECT public.delete_order('${ord}')`, errLike(/Only the owner/));
await t('staff changes store settings', `UPDATE public.store_settings SET settings = settings || '{"heroTitle":"x"}' RETURNING id`, (o) => err(o) || empty(o));
await t('staff promotes self to owner', `UPDATE public.admin_users SET role='owner' WHERE user_id='${STAFF}' RETURNING role`, (o) => err(o) || empty(o));
await t('staff reads audit log (owner only)', `SELECT * FROM public.audit_log`, empty);
await t('staff tampers audit log', `DELETE FROM public.audit_log RETURNING id`, err);
await t('staff logs CSV export', `SELECT public.log_admin_event('export_csv','orders',NULL,'{"rows":2}')`, ok);
await t('staff logs unknown event', `SELECT public.log_admin_event('anything')`, err);

console.log('\n== Owner ==');
await as('authenticated', ownerOldMfa);
await t('owner without recent MFA changes payment account', `UPDATE public.store_settings SET settings = jsonb_set(settings, '{paymentMethods,0,accountNumber}', '"0888999999"') RETURNING id`, errLike(/REAUTH_REQUIRED/));
await t('owner without recent MFA changes hero text (allowed)', `UPDATE public.store_settings SET settings = settings || '{"heroTitle":"Hello"}' RETURNING id`, (o) => o.ok && o.rows.length === 1);
await t('owner without recent MFA deletes order', `SELECT public.delete_order('${ord}')`, errLike(/REAUTH_REQUIRED/));
await t('owner without recent MFA demotes staff->owner', `UPDATE public.admin_users SET role='owner' WHERE user_id='${STAFF}'`, errLike(/REAUTH_REQUIRED/));
await as('authenticated', ownerMfa);
await t('owner with recent MFA changes payment account', `UPDATE public.store_settings SET settings = jsonb_set(settings, '{paymentMethods,0,accountNumber}', '"0888999999"') RETURNING id`, (o) => o.ok && o.rows.length === 1);
await t('owner sets javascript: maps link', `UPDATE public.store_settings SET settings = settings || '{"mapsUrl":"javascript:alert(1)"}'`, errLike(/https/));
await t('owner demotes self', `UPDATE public.admin_users SET role='staff' WHERE user_id='${OWNER}'`, errLike(/last|at least one owner|own role/));
await t('owner deletes order', `SELECT public.delete_order('${ord}')`, ok);
await t('owner reads audit log', `SELECT action, severity FROM public.audit_log ORDER BY id`, (o) => o.ok && o.rows.length > 5);
await t('audit has critical payment account change', `SELECT count(*)::int AS c FROM public.audit_log WHERE action='payment_accounts_changed' AND severity='critical'`, (o) => o.rows[0].c === 2);
await t('audit has payment verification', `SELECT count(*)::int AS c FROM public.audit_log WHERE action='payment_verified'`, (o) => o.rows[0].c === 1);
await t('owner edits audit log', `UPDATE public.audit_log SET action='x'`, err);
await as('authenticated', ownerNoMfa);
await t('owner aal1 has no admin access', `SELECT public.is_owner() AS o`, (o) => o.rows[0].o === false);
await db.exec(`RESET ROLE;`);
await t('last owner cannot be deleted', `DELETE FROM public.admin_users WHERE user_id='${OWNER}'`, errLike(/at least one owner/));
await t('break-glass: disable MFA requirement', `UPDATE private.security_config SET require_admin_mfa=false`, ok);
await as('authenticated', ownerNoMfa);
await t('owner aal1 has access after break-glass', `SELECT public.is_owner() AS o`, (o) => o.rows[0].o === true);
await as('authenticated', ownerMfa);
await t('owner cannot call revoke_user_sessions (service role only)', `SELECT public.revoke_user_sessions('${STAFF}')`, errLike(/permission denied/));
await t('owner cannot call internal stock function', `SELECT private.apply_stock_change('p1', 100, 'manual_admin_adjustment')`, errLike(/permission denied/));
await as('anon');
await t('anon XSS in testimony is stored as plain text (React escapes on display)', `SELECT public.submit_testimony('<img src=x onerror=alert(1)>','<script>alert(1)</script> nice', 5)`, ok);
console.log(`\n${pass} passed, ${fail} failed`);
