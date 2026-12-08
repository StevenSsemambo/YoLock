-- =====================================================================
-- Phase 1 smoke test (run each numbered block separately in the SQL Editor)
--
-- Before you start:
--   1. Supabase dashboard -> Authentication -> Users -> Add user (email + password).
--   2. Copy that user's UUID and replace <SELLER_UUID> everywhere below.
--   3. After block 1, replace <DEVICE_ID> everywhere below.
--
-- Each block sets the seller's identity for that one statement, so auth.uid()
-- works the same way it will when the dashboard calls these functions.
-- =====================================================================

-- 0. Set your seller profile (this is what the buyer sees on the lock screen)
update public.seller_profiles
   set business_name = 'SayMyTech Devices', phone = '0700 000 000'
 where id = '<SELLER_UUID>';

-- 1. Register a laptop sold on credit: 1,500,000 total, 500,000 paid, due in 30 days.
--    COPY device_id and enrollment_code from the result.
select
  set_config('request.jwt.claims', json_build_object('sub', '<SELLER_UUID>')::text, true),
  public.create_device(
    'HP EliteBook 840 - Test Buyer', 1500000, 'SN12345', 'Test Buyer', '0700111222',
    500000, now() + interval '30 days');

-- ---- Now run the curl commands from README.md step 4 (enroll, then check in) ----

-- 2. Lock it manually
select
  set_config('request.jwt.claims', json_build_object('sub', '<SELLER_UUID>')::text, true),
  public.set_lock('<DEVICE_ID>', true);
-- Check in again with curl: state should be "locked", lock_reason "manual".

-- 3. Generate an unlock code (3 days extension). COPY the code from the result.
select
  set_config('request.jwt.claims', json_build_object('sub', '<SELLER_UUID>')::text, true),
  public.generate_unlock_code('<DEVICE_ID>', 3, 48);
-- Redeem it with curl (README step 6). State should come back "active".

-- 4. Simulate an overdue device: push the due date into the past
update public.devices set status = 'active', lock_after = now() - interval '1 hour' where id = '<DEVICE_ID>';
-- Check in again: state "locked", lock_reason "overdue".

-- 5. Record a payment that moves the due date forward (unlocks it again)
select
  set_config('request.jwt.claims', json_build_object('sub', '<SELLER_UUID>')::text, true),
  public.record_payment('<DEVICE_ID>', 300000, 'Cash payment', now() + interval '14 days');
-- Check in again: state "active", amount_owed 700000.

-- 6. Pay off the rest: device becomes paid_off and can never auto-lock
select
  set_config('request.jwt.claims', json_build_object('sub', '<SELLER_UUID>')::text, true),
  public.record_payment('<DEVICE_ID>', 700000, 'Final payment');

-- 7. Release it (agent is told to uninstall itself)
select
  set_config('request.jwt.claims', json_build_object('sub', '<SELLER_UUID>')::text, true),
  public.release_device('<DEVICE_ID>');
-- Check in again: state "released".

-- 8. Review the audit trail
select created_at, event, detail from public.device_events
 where device_id = '<DEVICE_ID>' order by created_at;

-- 9. Security check: this must FAIL with "permission denied" (sellers cannot read secrets)
-- set role authenticated;
-- select * from public.device_secrets;
-- reset role;
