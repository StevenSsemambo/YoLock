import { isDemo, supabase } from './supabase';
import * as mock from './mock';

const unwrap = ({ data, error }) => {
  if (error) throw new Error(error.message);
  return data;
};
const rpc = async (fn, args) => unwrap(await supabase.rpc(fn, args));

async function currentUserId() {
  const { data } = await supabase.auth.getSession();
  if (!data.session) throw new Error('You are signed out. Sign in again.');
  return data.session.user.id;
}

const live = {
  auth: {
    async getUser() {
      const { data } = await supabase.auth.getSession();
      return data.session?.user ?? null;
    },
    onChange(cb) {
      const { data } = supabase.auth.onAuthStateChange((_event, session) => cb(session?.user ?? null));
      return () => data.subscription.unsubscribe();
    },
    async signIn(email, password) {
      unwrap(await supabase.auth.signInWithPassword({ email, password }));
    },
    async signUp(email, password) {
      const res = unwrap(await supabase.auth.signUp({ email, password }));
      return { needsConfirmation: !res.session };
    },
    async signOut() { await supabase.auth.signOut(); },
  },

  data: {
    async listDevices() {
      return unwrap(await supabase.from('devices').select('*').order('created_at', { ascending: false }));
    },

    async getDevice(id) {
      const [device, payments, events] = await Promise.all([
        supabase.from('devices').select('*').eq('id', id).single(),
        supabase.from('payments').select('*').eq('device_id', id).order('paid_at', { ascending: false }),
        supabase.from('device_events').select('*').eq('device_id', id).order('created_at', { ascending: false }).limit(50),
      ]);
      return { device: unwrap(device), payments: unwrap(payments), events: unwrap(events) };
    },

    createDevice: (f) =>
      rpc('create_device', {
        p_label: f.label,
        p_total_price: f.totalPrice,
        p_serial_number: f.serial,
        p_buyer_name: f.buyerName,
        p_buyer_phone: f.buyerPhone,
        p_initial_payment: f.initialPayment || 0,
        p_lock_after: f.lockAfter,
        p_max_offline_days: f.maxOfflineDays || 14,
      }),

    recordPayment: ({ id, amount, note, newLockAfter }) =>
      rpc('record_payment', { p_device_id: id, p_amount: amount, p_note: note || null, p_new_lock_after: newLockAfter }),

    setLock: ({ id, lock, extendDays = 0 }) =>
      rpc('set_lock', { p_device_id: id, p_lock: lock, p_extend_days: extendDays }),

    generateUnlockCode: ({ id, extendDays = 3, validHours = 48 }) =>
      rpc('generate_unlock_code', { p_device_id: id, p_extend_days: extendDays, p_valid_hours: validHours }),

    reissueEnrollmentCode: (id) => rpc('reissue_enrollment_code', { p_device_id: id }),
    releaseDevice: (id) => rpc('release_device', { p_device_id: id }),

    async getProfile() {
      return unwrap(await supabase.from('seller_profiles').select('*').maybeSingle()) ?? {};
    },
    async updateProfile(p) {
      const id = await currentUserId();
      unwrap(await supabase.from('seller_profiles').update(p).eq('id', id));
    },
  },
};

export const api = isDemo ? mock : live;
