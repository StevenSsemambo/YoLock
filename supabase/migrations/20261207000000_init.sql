-- =====================================================================
-- Device Lock - Phase 1 backend
-- Run this whole file once in the Supabase SQL Editor (new project).
-- =====================================================================

create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------

-- 8-character codes from an unambiguous 32-char alphabet (no I, O, 0, 1)
create or replace function public.gen_code(p_len int)
returns text
language plpgsql
volatile
set search_path = public, extensions
as $$
declare
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  result text := '';
begin
  for i in 1..p_len loop
    result := result || substr(alphabet, 1 + (get_byte(gen_random_bytes(1), 0) % 32), 1);
  end loop;
  return result;
end $$;

create or replace function public.sha256_hex(p text)
returns text
language sql
immutable
set search_path = public, extensions
as $$ select encode(digest(p, 'sha256'), 'hex') $$;

-- ---------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------

-- One profile per seller (shown on the buyer's lock screen)
create table public.seller_profiles (
  id            uuid primary key references auth.users(id) on delete cascade,
  business_name text,
  phone         text,
  lock_message  text default 'Your payment is overdue. Please contact the seller to arrange payment.',
  created_at    timestamptz not null default now()
);

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.seller_profiles (id) values (new.id) on conflict do nothing;
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Backfill profiles for users that already exist
insert into public.seller_profiles (id)
select id from auth.users
on conflict do nothing;

create table public.devices (
  id               uuid primary key default gen_random_uuid(),
  seller_id        uuid not null references auth.users(id) on delete cascade,
  label            text not null,
  serial_number    text,
  buyer_name       text,
  buyer_phone      text,
  total_price      numeric(14,2) not null check (total_price > 0),
  amount_paid      numeric(14,2) not null default 0 check (amount_paid >= 0),
  lock_after       timestamptz,   -- auto-lock when this passes
  status           text not null default 'pending'
                   check (status in ('pending','active','locked','paid_off','released')),
  max_offline_days int  not null default 14 check (max_offline_days between 1 and 90),
  hardware_id      text,
  hostname         text,
  agent_version    text,
  hardware_mismatch boolean not null default false,
  enrolled_at      timestamptz,
  last_seen_at     timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index devices_seller_idx on public.devices (seller_id);

-- Secrets live in their own table: sellers can never read these
create table public.device_secrets (
  device_id              uuid primary key references public.devices(id) on delete cascade,
  token_hash             text,
  enrollment_code_hash   text,
  enrollment_expires_at  timestamptz,
  failed_unlock_attempts int not null default 0,
  unlock_blocked_until   timestamptz
);
create unique index device_secrets_enroll_idx on public.device_secrets (enrollment_code_hash)
  where enrollment_code_hash is not null;

create table public.payments (
  id         uuid primary key default gen_random_uuid(),
  device_id  uuid not null references public.devices(id) on delete cascade,
  amount     numeric(14,2) not null check (amount > 0),
  note       text,
  paid_at    timestamptz not null default now()
);
create index payments_device_idx on public.payments (device_id);

create table public.unlock_codes (
  id          uuid primary key default gen_random_uuid(),
  device_id   uuid not null references public.devices(id) on delete cascade,
  code_hash   text not null,
  extend_days int  not null check (extend_days between 1 and 60),
  expires_at  timestamptz not null,
  used_at     timestamptz,
  created_at  timestamptz not null default now()
);
create index unlock_codes_device_idx on public.unlock_codes (device_id, code_hash);

create table public.device_events (
  id         bigint generated always as identity primary key,
  device_id  uuid not null references public.devices(id) on delete cascade,
  event      text not null,
  detail     jsonb,
  created_at timestamptz not null default now()
);
create index device_events_device_idx on public.device_events (device_id, created_at desc);

-- ---------------------------------------------------------------------
-- Row level security + grants
-- ---------------------------------------------------------------------

alter table public.seller_profiles enable row level security;
alter table public.devices         enable row level security;
alter table public.device_secrets  enable row level security;
alter table public.payments        enable row level security;
alter table public.unlock_codes    enable row level security;
alter table public.device_events   enable row level security;

create policy "sellers read own profile" on public.seller_profiles
  for select using (id = auth.uid());
create policy "sellers update own profile" on public.seller_profiles
  for update using (id = auth.uid()) with check (id = auth.uid());

create policy "sellers read own devices" on public.devices
  for select using (seller_id = auth.uid());

create policy "sellers read own payments" on public.payments
  for select using (exists (
    select 1 from public.devices d where d.id = payments.device_id and d.seller_id = auth.uid()));

create policy "sellers read own events" on public.device_events
  for select using (exists (
    select 1 from public.devices d where d.id = device_events.device_id and d.seller_id = auth.uid()));

-- device_secrets and unlock_codes: RLS on, no policies, no grants = unreachable from the API

revoke all on public.seller_profiles, public.devices, public.device_secrets,
              public.payments, public.unlock_codes, public.device_events
  from anon, authenticated;

grant select on public.seller_profiles, public.devices, public.payments, public.device_events
  to authenticated;
grant update (business_name, phone, lock_message) on public.seller_profiles to authenticated;

-- ---------------------------------------------------------------------
-- Device state (what the agent is told on every check-in)
-- ---------------------------------------------------------------------

create or replace function public.device_state(d public.devices)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_state  text;
  v_reason text;
  sp       public.seller_profiles;
begin
  select * into sp from public.seller_profiles where id = d.seller_id;

  if d.status = 'released' then
    v_state := 'released';
  elsif d.status = 'locked' then
    v_state := 'locked'; v_reason := 'manual';
  elsif d.status <> 'paid_off' and d.lock_after is not null and d.lock_after <= now() then
    v_state := 'locked'; v_reason := 'overdue';
  else
    v_state := 'active';
  end if;

  return jsonb_build_object(
    'state', v_state,
    'lock_reason', v_reason,
    'lock_after', d.lock_after,
    'server_time', now(),
    'paid_off', d.status = 'paid_off',
    'amount_owed', greatest(d.total_price - d.amount_paid, 0),
    'max_offline_days', d.max_offline_days,
    'checkin_interval_seconds', 60,
    'seller', jsonb_build_object(
      'name', sp.business_name, 'phone', sp.phone, 'message', sp.lock_message)
  );
end $$;

-- ---------------------------------------------------------------------
-- Seller RPCs (called from the dashboard with the seller's login)
-- ---------------------------------------------------------------------

create or replace function public.create_device(
  p_label           text,
  p_total_price     numeric,
  p_serial_number   text default null,
  p_buyer_name      text default null,
  p_buyer_phone     text default null,
  p_initial_payment numeric default 0,
  p_lock_after      timestamptz default null,
  p_max_offline_days int default 14
) returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_id      uuid;
  v_code    text;
  v_expires timestamptz := now() + interval '7 days';
begin
  if auth.uid() is null then raise exception 'Not authenticated'; end if;
  if coalesce(trim(p_label), '') = '' then raise exception 'Label is required'; end if;
  if p_total_price is null or p_total_price <= 0 then raise exception 'Total price must be greater than zero'; end if;
  if coalesce(p_initial_payment, 0) < 0 or coalesce(p_initial_payment, 0) >= p_total_price then
    raise exception 'Initial payment must be zero or less than the total price';
  end if;

  insert into public.devices
    (seller_id, label, serial_number, buyer_name, buyer_phone,
     total_price, amount_paid, lock_after, max_offline_days)
  values
    (auth.uid(), trim(p_label), p_serial_number, p_buyer_name, p_buyer_phone,
     p_total_price, coalesce(p_initial_payment, 0), p_lock_after, p_max_offline_days)
  returning id into v_id;

  v_code := public.gen_code(8);
  insert into public.device_secrets (device_id, enrollment_code_hash, enrollment_expires_at)
  values (v_id, public.sha256_hex(v_code), v_expires);

  if coalesce(p_initial_payment, 0) > 0 then
    insert into public.payments (device_id, amount, note) values (v_id, p_initial_payment, 'Initial payment');
  end if;

  insert into public.device_events (device_id, event) values (v_id, 'created');

  return jsonb_build_object(
    'device_id', v_id,
    'enrollment_code', v_code,
    'enrollment_expires_at', v_expires);
end $$;

-- New code for reinstalling the agent on an existing device
create or replace function public.reissue_enrollment_code(p_device_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  d         public.devices;
  v_code    text;
  v_expires timestamptz := now() + interval '7 days';
begin
  if auth.uid() is null then raise exception 'Not authenticated'; end if;
  select * into d from public.devices where id = p_device_id and seller_id = auth.uid() for update;
  if not found then raise exception 'Device not found'; end if;
  if d.status = 'released' then raise exception 'Device has been released'; end if;

  v_code := public.gen_code(8);
  update public.device_secrets
     set enrollment_code_hash = public.sha256_hex(v_code),
         enrollment_expires_at = v_expires
   where device_id = d.id;

  insert into public.device_events (device_id, event) values (d.id, 'enrollment_code_reissued');
  return jsonb_build_object('enrollment_code', v_code, 'enrollment_expires_at', v_expires);
end $$;

create or replace function public.record_payment(
  p_device_id      uuid,
  p_amount         numeric,
  p_note           text default null,
  p_new_lock_after timestamptz default null
) returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare d public.devices;
begin
  if auth.uid() is null then raise exception 'Not authenticated'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'Amount must be greater than zero'; end if;

  select * into d from public.devices where id = p_device_id and seller_id = auth.uid() for update;
  if not found then raise exception 'Device not found'; end if;
  if d.status = 'released' then raise exception 'Device has been released'; end if;

  insert into public.payments (device_id, amount, note) values (p_device_id, p_amount, p_note);

  -- Note: in UPDATE, column references on the right-hand side are the OLD row values.
  update public.devices set
    amount_paid = amount_paid + p_amount,
    lock_after  = coalesce(p_new_lock_after, lock_after),
    status = case
      when amount_paid + p_amount >= total_price then 'paid_off'
      when p_new_lock_after is not null and p_new_lock_after > now() and status = 'locked' then 'active'
      else status
    end,
    updated_at = now()
  where id = p_device_id
  returning * into d;

  insert into public.device_events (device_id, event, detail)
  values (p_device_id, 'payment', jsonb_build_object(
    'amount', p_amount, 'amount_paid', d.amount_paid, 'new_lock_after', d.lock_after));

  return jsonb_build_object(
    'amount_paid', d.amount_paid,
    'amount_owed', greatest(d.total_price - d.amount_paid, 0),
    'status', d.status,
    'lock_after', d.lock_after);
end $$;

-- Lock or unlock from the dashboard.
-- Unlocking an overdue device requires extension days, otherwise it would re-lock instantly.
create or replace function public.set_lock(
  p_device_id   uuid,
  p_lock        boolean,
  p_extend_days int default 0
) returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare d public.devices;
begin
  if auth.uid() is null then raise exception 'Not authenticated'; end if;
  select * into d from public.devices where id = p_device_id and seller_id = auth.uid() for update;
  if not found then raise exception 'Device not found'; end if;
  if d.status in ('pending', 'released') then raise exception 'Device is not enrolled or has been released'; end if;
  if d.status = 'paid_off' then raise exception 'Device is fully paid; nothing to lock'; end if;

  if p_lock then
    update public.devices set status = 'locked', updated_at = now() where id = d.id
    returning * into d;
  else
    if d.lock_after is not null and d.lock_after <= now() and coalesce(p_extend_days, 0) <= 0 then
      raise exception 'Device is past its due date. Provide extension days to unlock.';
    end if;
    update public.devices set
      status = 'active',
      lock_after = case
        when coalesce(p_extend_days, 0) > 0
          then greatest(coalesce(lock_after, now()), now() + make_interval(days => p_extend_days))
        else lock_after end,
      updated_at = now()
    where id = d.id
    returning * into d;
  end if;

  insert into public.device_events (device_id, event, detail)
  values (d.id, case when p_lock then 'locked_by_seller' else 'unlocked_by_seller' end,
          jsonb_build_object('extend_days', p_extend_days));

  return jsonb_build_object('status', d.status, 'lock_after', d.lock_after);
end $$;

-- One-time code the seller reads out to the buyer after agreeing a payment
create or replace function public.generate_unlock_code(
  p_device_id   uuid,
  p_extend_days int default 3,
  p_valid_hours int default 48
) returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  d         public.devices;
  v_code    text;
  v_expires timestamptz;
begin
  if auth.uid() is null then raise exception 'Not authenticated'; end if;
  if p_extend_days not between 1 and 60 then raise exception 'Extension must be 1-60 days'; end if;
  if p_valid_hours not between 1 and 168 then raise exception 'Code validity must be 1-168 hours'; end if;

  select * into d from public.devices where id = p_device_id and seller_id = auth.uid() for update;
  if not found then raise exception 'Device not found'; end if;
  if d.status in ('pending', 'released', 'paid_off') then
    raise exception 'Cannot generate an unlock code for a device in status %', d.status;
  end if;

  delete from public.unlock_codes where device_id = d.id and used_at is null;

  v_code := public.gen_code(8);
  v_expires := now() + make_interval(hours => p_valid_hours);
  insert into public.unlock_codes (device_id, code_hash, extend_days, expires_at)
  values (d.id, public.sha256_hex(v_code), p_extend_days, v_expires);

  insert into public.device_events (device_id, event, detail)
  values (d.id, 'unlock_code_generated', jsonb_build_object('extend_days', p_extend_days, 'expires_at', v_expires));

  return jsonb_build_object('code', v_code, 'extend_days', p_extend_days, 'expires_at', v_expires);
end $$;

-- Tells the agent to remove itself on its next check-in
create or replace function public.release_device(p_device_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare d public.devices;
begin
  if auth.uid() is null then raise exception 'Not authenticated'; end if;
  update public.devices set status = 'released', updated_at = now()
   where id = p_device_id and seller_id = auth.uid()
  returning * into d;
  if not found then raise exception 'Device not found'; end if;

  insert into public.device_events (device_id, event) values (d.id, 'released');
  return jsonb_build_object('status', d.status);
end $$;

-- ---------------------------------------------------------------------
-- Agent functions (only reachable through the Edge Functions / service role)
-- ---------------------------------------------------------------------

create or replace function public.agent_enroll(
  p_code_hash     text,
  p_token_hash    text,
  p_hardware_id   text,
  p_hostname      text,
  p_agent_version text
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  s public.device_secrets;
  d public.devices;
  v_old_hw text;
begin
  select * into s from public.device_secrets
   where enrollment_code_hash = p_code_hash and enrollment_expires_at > now()
   for update;
  if not found then return jsonb_build_object('error', 'invalid_or_expired_code'); end if;

  select * into d from public.devices where id = s.device_id for update;
  if d.status = 'released' then return jsonb_build_object('error', 'device_released'); end if;
  v_old_hw := d.hardware_id;

  -- The code is single-use; the old token (if any) stops working
  update public.device_secrets
     set token_hash = p_token_hash, enrollment_code_hash = null, enrollment_expires_at = null,
         failed_unlock_attempts = 0, unlock_blocked_until = null
   where device_id = d.id;

  update public.devices set
    hardware_id = p_hardware_id, hostname = p_hostname, agent_version = p_agent_version,
    hardware_mismatch = false, enrolled_at = now(), last_seen_at = now(),
    status = case when status = 'pending' then 'active' else status end,
    updated_at = now()
  where id = d.id
  returning * into d;

  insert into public.device_events (device_id, event, detail)
  values (d.id, 'enrolled', jsonb_build_object('hostname', p_hostname, 'previous_hardware_id', v_old_hw));

  return public.device_state(d) || jsonb_build_object('device_id', d.id);
end $$;

create or replace function public.agent_checkin(
  p_device_id     uuid,
  p_token_hash    text,
  p_hardware_id   text,
  p_agent_version text
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare d public.devices;
begin
  select dv.* into d
    from public.devices dv
    join public.device_secrets s on s.device_id = dv.id
   where dv.id = p_device_id and s.token_hash = p_token_hash;
  if not found then return jsonb_build_object('error', 'unauthorized'); end if;

  update public.devices
     set last_seen_at = now(), agent_version = coalesce(p_agent_version, agent_version)
   where id = d.id;

  if p_hardware_id is not null and d.hardware_id is distinct from p_hardware_id and not d.hardware_mismatch then
    update public.devices set hardware_mismatch = true where id = d.id;
    insert into public.device_events (device_id, event, detail)
    values (d.id, 'hardware_mismatch', jsonb_build_object('expected', d.hardware_id, 'got', p_hardware_id));
  end if;

  select * into d from public.devices where id = d.id;
  return public.device_state(d);
end $$;

create or replace function public.agent_redeem(
  p_device_id  uuid,
  p_token_hash text,
  p_code_hash  text
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  s public.device_secrets;
  u public.unlock_codes;
  d public.devices;
begin
  select * into s from public.device_secrets
   where device_id = p_device_id and token_hash = p_token_hash
   for update;
  if not found then return jsonb_build_object('error', 'unauthorized'); end if;

  if s.unlock_blocked_until is not null and s.unlock_blocked_until > now() then
    return jsonb_build_object(
      'error', 'too_many_attempts',
      'retry_after_seconds', ceil(extract(epoch from (s.unlock_blocked_until - now())))::int);
  end if;

  select * into u from public.unlock_codes
   where device_id = p_device_id and code_hash = p_code_hash
     and used_at is null and expires_at > now()
   order by created_at desc limit 1
   for update;

  if not found then
    -- 5 wrong codes = 15 minute block
    update public.device_secrets set
      failed_unlock_attempts = case when failed_unlock_attempts + 1 >= 5 then 0 else failed_unlock_attempts + 1 end,
      unlock_blocked_until   = case when failed_unlock_attempts + 1 >= 5
                                    then now() + interval '15 minutes' else unlock_blocked_until end
    where device_id = p_device_id;
    insert into public.device_events (device_id, event) values (p_device_id, 'unlock_code_failed');
    return jsonb_build_object('error', 'invalid_code');
  end if;

  update public.unlock_codes set used_at = now() where id = u.id;
  update public.device_secrets set failed_unlock_attempts = 0, unlock_blocked_until = null
   where device_id = p_device_id;

  select * into d from public.devices where id = p_device_id for update;
  if d.status in ('locked', 'active') then
    update public.devices set
      status = 'active',
      lock_after = greatest(coalesce(lock_after, now()), now() + make_interval(days => u.extend_days)),
      updated_at = now()
    where id = d.id
    returning * into d;
  end if;

  insert into public.device_events (device_id, event, detail)
  values (d.id, 'unlocked_by_code', jsonb_build_object('extend_days', u.extend_days));

  return public.device_state(d) || jsonb_build_object('ok', true);
end $$;

-- ---------------------------------------------------------------------
-- Function permissions
-- ---------------------------------------------------------------------

-- Internal + agent functions: service role only
revoke execute on function
  public.gen_code(int),
  public.sha256_hex(text),
  public.device_state(public.devices),
  public.agent_enroll(text, text, text, text, text),
  public.agent_checkin(uuid, text, text, text),
  public.agent_redeem(uuid, text, text)
from public, anon, authenticated;

grant execute on function
  public.agent_enroll(text, text, text, text, text),
  public.agent_checkin(uuid, text, text, text),
  public.agent_redeem(uuid, text, text)
to service_role;

-- Seller RPCs: logged-in users only
revoke execute on function
  public.create_device(text, numeric, text, text, text, numeric, timestamptz, int),
  public.reissue_enrollment_code(uuid),
  public.record_payment(uuid, numeric, text, timestamptz),
  public.set_lock(uuid, boolean, int),
  public.generate_unlock_code(uuid, int, int),
  public.release_device(uuid)
from public, anon;

grant execute on function
  public.create_device(text, numeric, text, text, text, numeric, timestamptz, int),
  public.reissue_enrollment_code(uuid),
  public.record_payment(uuid, numeric, text, timestamptz),
  public.set_lock(uuid, boolean, int),
  public.generate_unlock_code(uuid, int, int),
  public.release_device(uuid)
to authenticated;
