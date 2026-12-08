# YoLock dashboard (Phase 2)

React + Vite + Tailwind web app for sellers. Installable on a phone (PWA). Deploys to Netlify.

## Run it now (demo mode)

No Supabase needed. With no keys set, the app uses fake data stored in your browser and any email/password signs in.

```bash
cd dashboard
npm install
npm run dev
```

Open http://localhost:5173. The demo data covers every state: locked, overdue, due soon, waiting for install, on track and paid off. The lock, unlock and payment rules match the SQL functions in `supabase/migrations`.

## Connect it to Supabase (after Phase 1 is deployed)

1. Run the Phase 1 migration and deploy the three Edge Functions (see the root README).
2. Copy `.env.example` to `.env` and fill in the project URL and the anon/publishable key.
3. Restart `npm run dev`. The "Demo mode" banner disappears.
4. Sign up in the app, then add a laptop. Check that it shows up in the Supabase table editor.

Never put the service role key in this app. It only needs the anon/publishable key.

## Deploy to Netlify

- Base directory: `dashboard`
- Build command `npm run build`, publish directory `dist` (already in `netlify.toml`)
- Environment variables: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`

## Screens

| Screen | What it does |
|---|---|
| Sign in / create account | Seller login |
| Devices | Total owed, laptops grouped by urgency, search |
| Add laptop | Records the sale and shows the one-time install code |
| Laptop detail | Record payment, lock, unlock, unlock code, reinstall code, release, payments and activity |
| Settings | Business name, phone and message shown on the buyer's lock screen |

## Notes

- The service worker caches only the app shell, never data.
- Anyone can create a seller account for now. Restrict sign-ups (invite only or approval) before going public.
- Install codes and unlock codes are shown once and cannot be retrieved later, only reissued.
