# Patel Online Store

An online store for **Patel Online Store**, a Malawian business selling herbal and natural wellness products. Built with React, TypeScript and Supabase, with mobile money checkout, stock tracking and an admin dashboard.

## What's on the site

| Menu | Page | What it shows |
| --- | --- | --- |
| Business | `/business` | About the business, contact details, latest success stories |
| Business › Success Stories | `/success-stories` | Stories managed by the owner |
| Products | `/products`, `/product/:id` | Catalog with search, categories, price filter, product details |
| Health & Wellness | `/wellness`, `/wellness/:slug` | General health topics (not linked to products) |
| Health & Wellness › Testimonies | `/testimonies` | Approved customer testimonies and a form to submit one |
| FAQs | `/faqs` | Questions and answers managed by the owner |

Checkout supports Airtel Money, TNM Mpamba and bank transfer, with payment-proof upload and PDF receipts.

### Admin (`/admin`)

- **Inventory:** add and edit products, stock, featured products, in-store sales, CSV import and export
- **Orders and customers:** verify payments, approve or cancel orders, receipts
- **Website Content:** approve testimonies; edit success stories, wellness topics and FAQs
- **Settings** (owner only): business name and contact details, home page text, delivery areas, **payment account numbers**, staff accounts

### Health claims

The products are wellness products and food supplements, not medicines. The site deliberately does **not** link products to diseases or say they treat or cure anything. Every product page and the footer carry a disclaimer. Admin forms warn when text looks like a cure claim, and testimonies only appear after an admin approves them.

## Tech stack

React 19, TypeScript, Vite, Tailwind CSS 4, Supabase (Postgres, Auth, Storage, Realtime, Edge Functions), jsPDF, hosted on Vercel.

## Setup

### 1. Environment

Copy `.env.example` to `.env` and fill in the values from Supabase **Project Settings › API**:

```env
VITE_SUPABASE_URL=https://your-project-ref.supabase.co
VITE_SUPABASE_ANON_KEY=your-anon-public-key
```

Use the **anon / publishable** key only. Never put the `service_role` key in `.env` or in Vercel.

### 2. Database

Pick one:

- **SQL Editor (simplest):** open Supabase › SQL Editor › New query, paste the whole of [`supabase_schema.sql`](supabase_schema.sql), then click Run. Do this once, on a new project.
- **Supabase CLI:** `npx supabase login`, `npm run db:link`, then `npm run db:push`.

`supabase_schema.sql` is generated from `supabase/migrations`. After adding a migration, run `npm run db:schema`.

### 3. First owner account

In Supabase › Authentication › Users, click **Add user**, enter the owner's email and a strong password, and tick **Auto Confirm User**. Then run this in the SQL Editor, with the owner's email:

```sql
INSERT INTO public.admin_users (user_id, email, name, role)
SELECT id, lower(email), 'Owner', 'owner' FROM auth.users WHERE lower(email) = lower('owner@example.com');
```

Then sign in at `/admin` and open **Settings** to enter the business's real payment accounts and contact details.

### 4. Staff accounts (optional)

Creating staff from the admin dashboard uses the `admin-users` Edge Function:

```bash
npx supabase functions deploy admin-users
```

### 5. Run

```bash
npm install
npm run dev      # http://localhost:3000
npm run build
```

## Deployment

Import the repository into Vercel and add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` as environment variables. `vercel.json` already routes every path to the app.
