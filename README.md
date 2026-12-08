# YoLock

Remote lock for laptops sold on credit. Backend is Supabase; the Windows agent, lock screen and seller dashboard follow in later phases.

## Roadmap

- [x] Phase 1: Supabase backend (this folder)
- [x] Phase 2: Seller dashboard (React PWA, in `dashboard/`, runs in demo mode without Supabase)
- [ ] Phase 3: Windows service agent (.NET 8)
- [ ] Phase 4: Lock screen app (WPF)
- [ ] Phase 5: Hardening
- [ ] Phase 6: Installer and pilot
- [ ] Phase 7: Business layer

## Still to do before anything is live

- [ ] Run `supabase/migrations/20261207000000_init.sql` in a new Supabase project
- [ ] Deploy the three Edge Functions with `--no-verify-jwt` and pass `tests/smoke_test.sql`
- [ ] Put the Supabase URL and anon key in `dashboard/.env`
- [ ] Deploy `dashboard/` to Netlify
- [ ] Restrict seller sign-ups before going public

---


Supabase database + three Edge Functions the Windows agent will talk to.

```
supabase/migrations/20261207000000_init.sql   tables, RLS, seller RPCs, agent functions
supabase/functions/_shared/util.ts            shared helpers
supabase/functions/device-enroll/             installer trades enrollment code for a device token
supabase/functions/device-checkin/            agent polls every ~60s
supabase/functions/device-redeem/             buyer enters an unlock code
tests/smoke_test.sql                          seller-side test steps
```

## Setup

### 1. Create a new Supabase project
Use a fresh project, not one that holds another app's data. Note the **Project URL** and the project **ref** (the part before `.supabase.co`).

### 2. Run the migration
Dashboard -> SQL Editor -> paste the whole contents of `supabase/migrations/20261207000000_init.sql` -> Run.
It should finish with "Success. No rows returned".

### 3. Deploy the Edge Functions
Install the Supabase CLI, then from the `phase1` folder:

```bash
supabase login
supabase link --project-ref <YOUR_PROJECT_REF>
supabase functions deploy device-enroll  --no-verify-jwt
supabase functions deploy device-checkin --no-verify-jwt
supabase functions deploy device-redeem  --no-verify-jwt
```

`--no-verify-jwt` is required: the Windows agent has no Supabase login. It authenticates with its own per-device token instead. (If you keep a `supabase/config.toml`, the equivalent is `verify_jwt = false` under `[functions.device-enroll]`, `[functions.device-checkin]` and `[functions.device-redeem]`.)

`SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are injected automatically. Do not copy the service key anywhere else.

### 4. Enroll a device and check in
Run block 0 and block 1 of `tests/smoke_test.sql` first. Copy the `device_id` and `enrollment_code` from block 1.

**Enroll** (this is what the installer will do):

```bash
BASE=https://<YOUR_PROJECT_REF>.supabase.co/functions/v1

curl -s -X POST $BASE/device-enroll \
  -H "Content-Type: application/json" \
  -d '{"enrollment_code":"<ENROLLMENT_CODE>","hardware_id":"TEST-HW-001","hostname":"TEST-PC","agent_version":"0.0.1"}'
```

Save `device_token` from the response. It is shown once and never stored in plain text. Running the same enroll command a second time must fail with `invalid_or_expired_code`.

**Check in** (this is what the service will do every minute):

```bash
curl -s -X POST $BASE/device-checkin \
  -H "Content-Type: application/json" \
  -H "x-device-id: <DEVICE_ID>" \
  -H "x-device-token: <DEVICE_TOKEN>" \
  -d '{"hardware_id":"TEST-HW-001","agent_version":"0.0.1"}'
```

Expected: `"state":"active"`, `"amount_owed":1000000`, your seller name and phone.

PowerShell version of the same call:

```powershell
$h = @{ "x-device-id"="<DEVICE_ID>"; "x-device-token"="<DEVICE_TOKEN>" }
Invoke-RestMethod -Method Post -Uri "$BASE/device-checkin" -Headers $h `
  -ContentType "application/json" -Body '{"hardware_id":"TEST-HW-001"}'
```

If you get a 401 from the gateway before the function runs, add `-H "apikey: <YOUR_ANON_OR_PUBLISHABLE_KEY>"`.

### 5. Walk through the lock scenarios
Run blocks 2, 4, 5, 6 and 7 of `tests/smoke_test.sql`, checking in with curl after each one. The expected result is written next to each block.

### 6. Redeem an unlock code
Lock the device (block 2), generate a code (block 3), then:

```bash
curl -s -X POST $BASE/device-redeem \
  -H "Content-Type: application/json" \
  -H "x-device-id: <DEVICE_ID>" \
  -H "x-device-token: <DEVICE_TOKEN>" \
  -d '{"code":"<UNLOCK_CODE>"}'
```

Expected: `"ok":true,"state":"active"` and `lock_after` about 3 days ahead. Using the same code again fails. Five wrong codes in a row return HTTP 429 for 15 minutes.

## What to check before moving on

- [ ] Enroll works once and the code cannot be reused
- [ ] Check-in returns `active`, then `locked` (manual), then `locked` (overdue), then `active` after a payment
- [ ] Unlock code works once; wrong codes are counted and blocked
- [ ] `device_events` shows the full trail (smoke test block 8)
- [ ] Block 9 fails with "permission denied" (sellers cannot read secrets)

## Agent API contract (for Phase 3)

All endpoints: `POST`, JSON, base `https://<ref>.supabase.co/functions/v1`.

| Endpoint | Auth headers | Body | Success response |
|---|---|---|---|
| `/device-enroll` | none | `enrollment_code`, `hardware_id`, `hostname?`, `agent_version?` | state object + `device_id` + `device_token` |
| `/device-checkin` | `x-device-id`, `x-device-token` | `hardware_id?`, `agent_version?` | state object |
| `/device-redeem` | `x-device-id`, `x-device-token` | `code` | state object + `ok: true` |

State object:

```json
{
  "state": "active | locked | released",
  "lock_reason": "manual | overdue | null",
  "lock_after": "2026-12-20T10:00:00Z",
  "server_time": "2026-12-07T10:00:00Z",
  "paid_off": false,
  "amount_owed": 1000000,
  "max_offline_days": 14,
  "checkin_interval_seconds": 60,
  "seller": { "name": "...", "phone": "...", "message": "..." }
}
```

Errors: `401 unauthorized`, `400 invalid_request | invalid_or_expired_code | invalid_code | device_released`, `429 too_many_attempts` (with `retry_after_seconds`), `500 server_error`.

Agent rules the server data supports:
- `state: released` means uninstall.
- `state: locked` means show the lock screen.
- Cache `lock_after` and `server_time` locally and lock offline once `lock_after` passes.
- Lock if there has been no successful check-in for `max_offline_days`.

## Design notes

- **Secrets are separated.** Device tokens, enrollment codes and unlock codes are stored only as SHA-256 hashes, in tables sellers cannot read.
- **Sellers cannot write directly.** They only read their own rows. Every change goes through a function that checks ownership and writes the audit log.
- **Unlocking an overdue device needs an extension.** Otherwise it would re-lock on the next check-in.
- **Recording a payment with a new due date unlocks a manually locked device.** Paying off the full price sets `paid_off`, which can never auto-lock.
- **Hardware mismatch is flagged, not punished (yet).** If the device ID changes after enrollment, `hardware_mismatch` is set and logged. The policy for that comes in Phase 5.
- **Unlock codes need internet in this phase.** Offline-verifiable codes come with the lock screen in Phase 4.
- **The dead-man switch default is 14 days** (per device, 1-90). A buyer without internet for longer gets locked and needs an offline code, so set it with your buyers' reality in mind.
- **Enrollment brute-forcing** is impractical (32^8 codes, 7-day expiry, single use), but add rate limiting at the edge before going public.
