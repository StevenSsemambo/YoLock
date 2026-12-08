// Demo backend. Same shape as the real API in api.js, backed by localStorage.
// It mirrors the rules enforced by the SQL functions so the UI behaves the same way.
const KEY = 'yolock-demo-v1';
const SESSION = 'yolock-demo-session';
const DAY = 864e5;
const iso = (days, hours = 0) => new Date(Date.now() + days * DAY + hours * 36e5).toISOString();
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : String(Math.random()).slice(2));
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const code = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => ALPHABET[b % 32]).join('');

function device(over) {
  return {
    id: uid(), serial_number: null, buyer_phone: null, amount_paid: 0, lock_after: null,
    status: 'active', max_offline_days: 14, hardware_id: 'DEMO-HW', hostname: 'DESKTOP-DEMO',
    agent_version: '0.1.0', hardware_mismatch: false, enrolled_at: iso(-40), last_seen_at: iso(0, -2),
    created_at: iso(-40), updated_at: iso(-1), ...over,
  };
}

function seed() {
  const devices = [
    device({ label: 'HP EliteBook 840 G5', buyer_name: 'Grace Nakato', buyer_phone: '0772 000 111',
      total_price: 1800000, amount_paid: 600000, lock_after: iso(-2), last_seen_at: iso(0, -3) }),
    device({ label: 'Dell Latitude 7490', buyer_name: 'Moses Kato', buyer_phone: '0701 222 333',
      total_price: 1500000, amount_paid: 900000, lock_after: iso(5), status: 'locked', last_seen_at: iso(-1) }),
    device({ label: 'Lenovo ThinkPad T480', buyer_name: 'Ritah Auma', buyer_phone: '0755 444 555',
      total_price: 1400000, amount_paid: 700000, lock_after: iso(2), last_seen_at: iso(0, -1) }),
    device({ label: 'Acer Aspire 5', buyer_name: 'Brian Okello', buyer_phone: '0783 666 777',
      total_price: 1100000, amount_paid: 300000, lock_after: iso(21), last_seen_at: iso(0, -6) }),
    device({ label: 'HP ProBook 450', buyer_name: 'Sarah Tumusiime', buyer_phone: '0706 888 999',
      total_price: 1300000, amount_paid: 400000, lock_after: iso(30), status: 'pending',
      hardware_id: null, hostname: null, agent_version: null, enrolled_at: null, last_seen_at: null,
      created_at: iso(0, -5) }),
    device({ label: 'Dell Inspiron 15', buyer_name: 'Peter Mugisha', buyer_phone: '0782 123 456',
      total_price: 1200000, amount_paid: 1200000, status: 'paid_off', last_seen_at: iso(-3) }),
  ];
  const payments = devices.flatMap((d) =>
    d.amount_paid > 0
      ? [{ id: uid(), device_id: d.id, amount: d.amount_paid, note: 'Payments so far', paid_at: iso(-20) }]
      : []);
  const events = devices.map((d) => ({
    id: uid(), device_id: d.id, event: 'created', detail: null, created_at: d.created_at,
  }));
  return {
    profile: {
      business_name: 'Demo Gadgets Jinja', phone: '0700 123 456',
      lock_message: 'Your payment is overdue. Please contact the seller to arrange payment.',
    },
    devices, payments, events,
  };
}

let db = (() => {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return JSON.parse(raw);
  } catch { /* fall through to seed data */ }
  return seed();
})();
const save = () => localStorage.setItem(KEY, JSON.stringify(db));
const log = (device_id, event, detail = null) =>
  db.events.unshift({ id: uid(), device_id, event, detail, created_at: new Date().toISOString() });
const find = (id) => {
  const d = db.devices.find((x) => x.id === id);
  if (!d) throw new Error('Device not found');
  return d;
};
const touch = (d) => { d.updated_at = new Date().toISOString(); save(); };

const listeners = new Set();
const demoUser = () => (localStorage.getItem(SESSION) ? { id: 'demo', email: 'demo@yolock.app' } : null);
const emit = () => listeners.forEach((f) => f(demoUser()));

export const auth = {
  async getUser() { return demoUser(); },
  onChange(cb) { listeners.add(cb); return () => listeners.delete(cb); },
  async signIn() { localStorage.setItem(SESSION, '1'); emit(); },
  async signUp() { localStorage.setItem(SESSION, '1'); emit(); return { needsConfirmation: false }; },
  async signOut() { localStorage.removeItem(SESSION); emit(); },
};

export const data = {
  async listDevices() { return structuredClone(db.devices); },

  async getDevice(id) {
    const device = find(id);
    return {
      device: structuredClone(device),
      payments: db.payments.filter((p) => p.device_id === id).sort((a, b) => b.paid_at.localeCompare(a.paid_at)),
      events: db.events.filter((e) => e.device_id === id).slice(0, 50),
    };
  },

  async createDevice(f) {
    if (f.initialPayment < 0 || f.initialPayment >= f.totalPrice)
      throw new Error('Initial payment must be zero or less than the total price');
    const d = device({
      label: f.label, serial_number: f.serial, buyer_name: f.buyerName, buyer_phone: f.buyerPhone,
      total_price: f.totalPrice, amount_paid: f.initialPayment || 0, lock_after: f.lockAfter,
      max_offline_days: f.maxOfflineDays || 14, status: 'pending', hardware_id: null, hostname: null,
      agent_version: null, enrolled_at: null, last_seen_at: null, created_at: new Date().toISOString(),
    });
    db.devices.unshift(d);
    if (d.amount_paid > 0)
      db.payments.push({
        id: uid(), device_id: d.id, amount: d.amount_paid, note: 'Initial payment', paid_at: new Date().toISOString(),
      });
    log(d.id, 'created');
    save();
    return { device_id: d.id, enrollment_code: code(), enrollment_expires_at: iso(7) };
  },

  async recordPayment({ id, amount, note, newLockAfter }) {
    if (!(amount > 0)) throw new Error('Amount must be greater than zero');
    const d = find(id);
    if (d.status === 'released') throw new Error('Device has been released');
    db.payments.push({
      id: uid(), device_id: id, amount, note: note || null, paid_at: new Date().toISOString(),
    });
    const paid = Number(d.amount_paid) + amount;
    if (newLockAfter) d.lock_after = newLockAfter;
    if (paid >= d.total_price) d.status = 'paid_off';
    else if (newLockAfter && new Date(newLockAfter) > new Date() && d.status === 'locked') d.status = 'active';
    d.amount_paid = paid;
    log(id, 'payment', { amount, amount_paid: paid, new_lock_after: d.lock_after });
    touch(d);
  },

  async setLock({ id, lock, extendDays = 0 }) {
    const d = find(id);
    if (d.status === 'pending' || d.status === 'released')
      throw new Error('Device is not enrolled or has been released');
    if (d.status === 'paid_off') throw new Error('Device is fully paid; nothing to lock');
    if (lock) {
      d.status = 'locked';
    } else {
      const overdue = d.lock_after && new Date(d.lock_after) <= new Date();
      if (overdue && !(extendDays > 0))
        throw new Error('Device is past its due date. Provide extension days to unlock.');
      d.status = 'active';
      if (extendDays > 0) {
        const target = Date.now() + extendDays * DAY;
        const current = d.lock_after ? new Date(d.lock_after).getTime() : 0;
        d.lock_after = new Date(Math.max(current, target)).toISOString();
      }
    }
    log(id, lock ? 'locked_by_seller' : 'unlocked_by_seller', { extend_days: extendDays });
    touch(d);
  },

  async generateUnlockCode({ id, extendDays = 3, validHours = 48 }) {
    const d = find(id);
    if (['pending', 'released', 'paid_off'].includes(d.status))
      throw new Error(`Cannot generate an unlock code for a device in status ${d.status}`);
    const expires = new Date(Date.now() + validHours * 36e5).toISOString();
    log(id, 'unlock_code_generated', { extend_days: extendDays, expires_at: expires });
    save();
    return { code: code(), extend_days: extendDays, expires_at: expires };
  },

  async reissueEnrollmentCode(id) {
    const d = find(id);
    if (d.status === 'released') throw new Error('Device has been released');
    log(id, 'enrollment_code_reissued');
    save();
    return { enrollment_code: code(), enrollment_expires_at: iso(7) };
  },

  async releaseDevice(id) {
    const d = find(id);
    d.status = 'released';
    log(id, 'released');
    touch(d);
  },

  async getProfile() { return structuredClone(db.profile); },
  async updateProfile(p) { db.profile = { ...db.profile, ...p }; save(); },
};
