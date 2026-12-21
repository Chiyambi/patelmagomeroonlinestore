# Security — Patel Online Store

This file records the December 2026 security review: what was found, what was changed, how it was tested, and what still has to be done outside the code. It does not certify the site as secure. It is a record of the controls in place and of the known gaps.

## 1. How the protection works

- **The database is the security boundary.** The browser uses only the public anon key, so every rule is enforced in Postgres: row-level security, column grants, and `SECURITY DEFINER` functions with `search_path = ''`. Admin access is checked with `is_admin()` / `is_owner()`, never with frontend state alone.
- **Admins need multi-factor sign-in.** `is_admin()` returns true only for a session at `aal2` (password plus an authenticator code). For payment accounts, role changes, order deletion and staff accounts, the code must also have been entered within the last 15 minutes.
- **Orders, payments and stock change only through server functions.** These are `place_order`, `review_order`, `cancel_order`, `delete_order`, `record_in_store_sale` and `set_stock_level`. Browsers cannot insert, update or delete rows in `orders`. Stock columns cannot be changed by a direct update.
- **Payment proofs are private.** Only admins can open them, through signed links that expire after 2 minutes.
- **Sensitive actions are recorded.** `audit_log` is append-only, and only the owner can read it, from admin › Settings › Security log.

## 2. What was found

| # | Severity | Finding | Status |
|---|----------|---------|--------|
| 1 | Critical | Bucket `payment-proofs` was public, and a policy let anyone list and download every proof (customers' payment screenshots). | Fixed and tested |
| 2 | Critical | Order total, price and status were set by the browser. Anyone could create an order with any total, already marked `Paid`. | Fixed and tested |
| 3 | High | `decrement_stock` could be called without logging in, so anyone could empty the stock. `restore_stock` was callable too. | Fixed and tested (functions removed) |
| 4 | High | The `admin-users` function let the owner reset passwords or delete any account, including customers' (account takeover). CORS was `*`, and it ran without MFA. | Fixed. Not run (no Deno here) |
| 5 | High | No MFA for admin accounts. | Fixed. Database tests pass; the login flow has not been tested in a browser |
| 6 | High | `stock_history` (sales volumes) was readable by anyone. | Fixed and tested |
| 7 | High | Approving an order changed status and stock in two separate calls, so stock could be lost or oversold. Every approval took 1 unit, whatever the quantity. | Fixed and tested (atomic, per item) |
| 8 | High | Editing a product wrote the browser's copy of the stock back, overwriting sales made meanwhile. An unused "push to database" helper could overwrite all products and orders. | Fixed (optimistic-locked stock updates; helper deleted) |
| 9 | Medium | In-store sale took the stock before saving the order; if saving failed, the stock was lost. Order IDs could collide. | Fixed and tested |
| 10 | Medium | No duplicate-payment protection: the same transaction or screenshot could pay for several orders. | Fixed and tested (unique transaction ID and proof per order) |
| 11 | Medium | Raw database errors were shown to customers. | Fixed |
| 12 | Medium | CSV exports allowed spreadsheet formula injection (e.g. a customer name starting with `=`). CSV import was a naive split with no validation. | Fixed |
| 13 | Medium | Uploads trusted the file name and browser type. Product images allowed PDF. Original file names were stored. | Fixed (content signature check, random names, bucket MIME/size limits) |
| 14 | Medium | No rate limits on testimonies, orders, proof uploads or referral-code lookups (name harvesting). | Fixed and tested |
| 15 | Medium | No HTTP security headers. | Fixed (CSP in report-only mode, see §5) |
| 16 | Medium | Vite dev server open to the network (`--host=0.0.0.0`) with a critical advisory (remote code execution). There were 8 npm advisories in total. | Fixed (`npm audit`: 0) |
| 17 | Low | The last owner could be removed or demoted, locking the store out. | Fixed and tested |
| 18 | Low | Owner settings accepted `javascript:` links (map link). | Fixed and tested |
| 19 | Low | Unused dependencies (`@google/genai`, `express`, `motion`, `lucide-react`, `canvg`). | Removed |
| 20 | Info | Admin sessions never timed out on the device. | 30-minute idle sign-out added |

## 3. What changed

**New migration:** `supabase/migrations/20260803000000_security_hardening.sql`. It is safe to run more than once.

**New files:**
- `src/components/admin/MfaComponents.tsx`
- `src/components/admin/AuditLogPanel.tsx`
- `src/lib/csv.ts`
- `tests/database-security.test.mjs`
- `scripts/check-bundle-secrets.mjs`
- `.github/dependabot.yml`
- `.github/workflows/security.yml`

**Changed files:**
- `src/App.tsx`, `src/components/AdminLoginScreen.tsx`, `src/components/AdminScreen.tsx`, `src/components/CheckoutModal.tsx` (adds a **Transaction ID** field)
- `src/components/MemberScreens.tsx`, `src/components/admin/MembersPanel.tsx`, `src/components/admin/StoreSettingsEditor.tsx`
- `src/lib/content.ts`, `src/lib/friendlyError.ts`, `src/lib/supabase.ts`, `src/lib/uploadValidation.ts`, `src/types.ts`
- `supabase/functions/admin-users/index.ts`, `supabase/config.toml`, `vercel.json`, `package.json`

**Deleted:** `src/lib/supabaseSync.ts`.

**Breaking changes, all intended:**
- Admins must set up an authenticator app at their next sign-in.
- Checkout now asks for the transaction ID.
- Older orders' proofs still open; their old public links stop working once the bucket is private.

## 4. Testing

`npm run test:security` runs every migration in an in-memory Postgres (PGlite) with stand-ins for Supabase's `auth` and `storage` schemas. **92 of 92 checks pass.** They cover:
- visitor, member, staff without MFA, staff with MFA and owner
- reading orders, proofs, the audit log and admin records
- changing prices, totals, status and stock
- approving twice, overselling and failed sales rolling back
- reused transaction IDs and proofs
- SQL injection and XSS payloads stored as plain text
- rate limits, role escalation, removing the last owner, payment-account changes without recent MFA, and the break-glass switch

**Also run:**
- `npm run typecheck`: passes
- `npm run build`: passes
- `npm audit`: 0 vulnerabilities
- bundle secret scan: clean

**Not yet tested. Do these before launch:**
- The app in a browser: checkout, MFA setup and sign-in, the re-authentication prompt, proof viewing, CSV import and export.
- The deployed Edge Function.
- OWASP ZAP against a staging deployment.
- Supabase Security Advisor (Dashboard › Advisors).

PGlite is not the real Supabase: Storage API behaviour, `auth.sessions` and request headers are simulated.

## 5. Required setup outside the code

1. **Run the migrations, in order, in the SQL Editor:** `20260802000000_members_referrals_videos.sql`, then `20260803000000_security_hardening.sql`.
2. **Authentication › Sign In / Providers › Email:**
   - minimum password length 10
   - require letters and digits
   - turn on *Secure password change*
   - turn on leaked-password protection (Pro plan)
3. **Authentication › Multi-Factor:** TOTP must be enabled (it is by default). The first admin sign-in after the migration shows a QR code.
4. **Authentication › Rate Limits:** keep the defaults or stricter. Consider turning on CAPTCHA protection (Cloudflare Turnstile) for sign-in and sign-up against brute force.
5. **Authentication › URL Configuration:** set Site URL to the live domain, and add `/account` and `/reset-password` on it as redirect URLs.
6. **Edge Function:**
   - set the secret: `npx supabase secrets set ALLOWED_ORIGINS=https://your-domain.example`
   - deploy: `npx supabase functions deploy admin-users`
7. **Data API settings:** expose only `public` (and `graphql_public`). Do not expose `private` or `storage`.
8. **Vercel:**
   - add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` only. Never add the service_role or secret key.
   - turn on Deployment Protection for preview deployments.
   - use a separate Supabase project for staging/preview so tests never touch real customers.
9. **Content-Security-Policy:**
   - it ships as `Content-Security-Policy-Report-Only`.
   - after a week with no violations in the browser console (checkout, admin, videos, receipts), rename the header in `vercel.json` to `Content-Security-Policy`, replacing the current minimal one.
   - if the Supabase project changes, update `connect-src`.
10. **GitHub:**
    - enable Secret scanning and Push protection (Settings › Code security).
    - add a branch protection rule on `main` that requires the "Checks" workflow.
    - CodeQL is free for public repositories; enable it if the repo is public.
11. **Break-glass:** if every admin loses their authenticator phone, run `UPDATE private.security_config SET require_admin_mfa = false;` in the SQL Editor. Then remove the lost factor in Authentication › Users and switch MFA back on.

## 6. Remaining risks

- **Payment screenshots are not proof of payment.** Mobile money is still verified by hand: before approving, check the transaction ID and amount in the Airtel Money / TNM Mpamba merchant statement or the bank statement. Automatic verification needs the providers' merchant APIs (credentials and a contract). Once available, add a webhook Edge Function with signature checks and replay protection, and make it the only path to `Paid`.
- **No malware scanning of uploads.** Content signatures are checked in the browser and type/size limits in Storage, but files are not scanned. Proofs are opened only by admins, from a separate Supabase domain.
- **Abandoned proof files.** If an order fails after its proof uploads, the file stays in Storage. Delete old unattached proofs periodically.
- **Rate limits are approximate.** They are keyed on the client IP passed by Supabase; if no IP is available, a much higher shared limit applies.
- **Payment account numbers are public.** Customers need them to pay. Changes are owner-only, need a fresh MFA code and are logged as critical.
- **Staff can edit prices.** This is by design. Every price change is logged as a warning.
- **No alerts by email or SMS.** Critical events appear in the Security log, with a 7-day banner. Real-time alerts need an external service, for example a Supabase Database Webhook to email or WhatsApp.
- **Legal compliance is not established.** The Data Protection Act, 2024 (Malawi) places duties on the business: lawful basis and purpose, data minimisation, data subject rights, security safeguards, breach notification to the Data Protection Authority, and cross-border transfer rules (Supabase hosts data outside Malawi). The technical controls here support those duties but do not by themselves make the business compliant. Have a privacy notice written and get local legal advice.

## 7. Backups and recovery

- **Supabase backups:**
  - the Free plan has no downloadable backups
  - the Pro plan has daily backups (7 days)
  - Point-in-Time Recovery is a paid add-on
  - a Pro plan is recommended once real orders arrive
- **Independent copy:**
  - run a weekly `pg_dump` with the database connection string (Settings › Database). Store it encrypted (e.g. `age` or 7-Zip AES) somewhere outside the Supabase account.
  - also copy the `product-images` and `payment-proofs` buckets (`npx supabase storage cp -r`).
  - never commit dumps or connection strings.
- **Targets:**
  - recovery point objective: 24 hours (Pro daily backups); 1 week with the manual weekly dump
  - recovery time objective: 4 hours
  - restore into a scratch project every 3 months to prove the backups work
- **Who can reach backups:** only the owner. Keep the database password in a password manager.

## 8. If something goes wrong

1. **Contain.**
   - remove the affected admin in admin › Settings; their database access stops at once
   - or reset their password
   - if a key leaked, rotate it in Supabase › Settings › API: for the anon key, generate new keys and update Vercel; for the service_role key, rotate it and redeploy the Edge Function
2. **Investigate.** Use the Security log, Supabase › Logs (Auth, API, Storage) and Authentication › Audit Logs.
3. **Restore.** Use backups if data was changed. Check `stock_history` and `audit_log` before/after values.
4. **Notify.** Tell affected customers, and the Data Protection Authority where the Act requires it.
5. **Record and fix.** Write down what happened and fix the cause.

## 9. Production checklist

- [ ] Both new migrations run; `SELECT public FROM storage.buckets WHERE id = 'payment-proofs'` returns `false`
- [ ] Owner and every staff member have signed in once and set up the authenticator app
- [ ] Auth settings from §5 applied; Site URL and redirects set
- [ ] `ALLOWED_ORIGINS` set and `admin-users` deployed; staff create/reset/delete tried once
- [ ] Payment accounts entered (needs a fresh code); a test order placed and approved; stock and Security log checked
- [ ] Vercel env vars contain no secret keys; preview protection on
- [ ] CSP report-only checked, then enforced
- [ ] GitHub secret scanning, push protection and branch protection on
- [ ] Backup plan in place and one test restore done
- [ ] Privacy notice published
