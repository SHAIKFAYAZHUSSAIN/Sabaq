# Supabase Setup Guide — Sabaq (سبق) Feedback & Reviews

## 1. Create a Supabase Project
1. Sign in at https://supabase.com and create a new project.
2. Open **SQL Editor** → **New query**.
3. Paste the full contents of `supabase/schema.sql` and click **Run**.

## 2. Create Your Private Administrator Account
1. Open **Authentication** → **Users** → **Add user** (create your email + strong password).
2. Copy the new user's **UUID**.
3. Run this SQL in **SQL Editor**:
```sql
INSERT INTO public.admin_users (user_id)
VALUES ('YOUR-ADMIN-USER-UUID-HERE');
```
Only users listed in `public.admin_users` can read private feedback, view optional emails, approve/unpublish reviews, mark complaints resolved, or delete entries.

## 3. Connect the Static Website
1. In Supabase, open **Project Settings** → **API**.
2. Copy your **Project URL** and **`anon` `public` key** (never use the `service_role` key!).
3. Update `web/config.js`:
```js
window.SABAQ_SUPABASE_URL = "https://your-project-id.supabase.co";
window.SABAQ_SUPABASE_ANON_KEY = "your-public-anon-key";
```
4. Commit & push (or deploy with Vercel). The `anon` key is intentionally public and protected by Row Level Security (RLS).

## 4. Access the Private Admin Dashboard
- Visit: **`https://sabaq-delta.vercel.app/admin/feedback`** (intentionally omitted from public navigation).
- Sign in with your Supabase administrator account.
