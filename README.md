# UPFSDA Pharmacy Compliance & Price Disclosure Portal

Production web application built with React, Vite, Tailwind CSS, React Router, and Supabase (PostgreSQL + Auth + Storage) for UPFSDA pharmacy self-disclosure compliance (`UP FDA Order Dated 01/10/2026`).

## Routes

- `/` — Portal Home, Store Lookup by code/slug, and Pharmacy Directory
- `/:slug/home` — Public QR Disclosure Page (zero-login customer view with Drug License, Pharmacist verification, PTR/PTC stock list, Rx upload, and counter/ward order cart)
- `/login` — Store Admin Email & Password Login
- `/register` — Pharmacy Onboarding & Registration
- `/admin` — Authenticated Store Admin Dashboard (Stock & PTR/PTC Manager, CSV Import, Store & Pharmacist Profile, Rx & Orders Inbox)
- `/admin/standee` — Printable A4/A5 Counter QR Standee

## Setup (Supabase + Local Dev)

1. **Install dependencies**
   ```bash
   npm install
   ```

2. **Create a Supabase project**
   - Open your Supabase dashboard -> **SQL Editor** -> **New Query**.
   - Paste and run the full contents of [`supabase/schema.sql`](supabase/schema.sql).
   - This creates `stores`, `medicines`, `prescription_requests`, `store_orders`, RLS policies, automatic stock timestamp triggers, and the `pharmacy-assets` storage bucket.

3. **Configure environment variables**
   ```bash
   cp .env.example .env
   ```
   Fill in `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` from **Project Settings -> API** in Supabase.

4. **Disable Supabase signup confirmation emails**
   - In the Supabase dashboard, open **Authentication -> Providers -> Email** and turn off **Confirm email**. Supabase owns this setting; it cannot be disabled from the browser client.
   - Django registration does not require or send an email OTP. Its legacy OTP endpoints are not registered.

5. **Run development server**
   ```bash
   npm run dev
   ```

## Deployment (Vercel / VPS / Docker)

- **Vercel**: [`vercel.json`](vercel.json) is pre-configured with SPA rewrites so `/:slug/home`, `/admin`, `/login`, and `/register` work on direct load/refresh. Add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in Vercel Environment Variables.
- **Netlify**: `public/_redirects` is preserved for SPA fallback.
- **Custom VPS / Docker**: Build with `npm run build` and serve `dist/` with SPA fallback to `index.html`.
