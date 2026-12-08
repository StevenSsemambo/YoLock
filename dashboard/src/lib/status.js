const DAY = 864e5;

// What the seller sees. The database only stores seller-set status; "overdue"
// is derived from the due date, exactly as the server does when the laptop checks in.
export function deviceStatus(d, now = Date.now()) {
  const due = d.lock_after ? new Date(d.lock_after).getTime() : null;

  if (d.status === 'released') return { key: 'released', label: 'Released', tone: 'muted', rank: 6 };
  if (d.status === 'paid_off') return { key: 'paid', label: 'Paid off', tone: 'ok', rank: 5 };
  if (d.status === 'pending') return { key: 'pending', label: 'Waiting for install', tone: 'muted', rank: 3 };
  if (d.status === 'locked') return { key: 'locked', label: 'Locked', tone: 'lock', rank: 0 };
  if (due !== null && due <= now) return { key: 'overdue', label: 'Overdue', tone: 'lock', rank: 1 };
  if (due !== null && due - now <= 3 * DAY) {
    const days = Math.ceil((due - now) / DAY);
    return { key: 'soon', label: days <= 1 ? 'Due within a day' : `Due in ${days} days`, tone: 'warn', rank: 2 };
  }
  return { key: 'ok', label: 'On track', tone: 'ok', rank: 4 };
}

export const GROUPS = [
  { id: 'attention', title: 'Needs attention', ranks: [0, 1, 2] },
  { id: 'pending', title: 'Waiting for installation', ranks: [3] },
  { id: 'track', title: 'On track', ranks: [4] },
  { id: 'closed', title: 'Closed', ranks: [5, 6] },
];

export const owedOn = (d) => Math.max(Number(d.total_price) - Number(d.amount_paid), 0);

export const EVENT_LABELS = {
  created: 'Device added',
  enrolled: 'Software installed on the laptop',
  payment: 'Payment recorded',
  locked_by_seller: 'You locked the laptop',
  unlocked_by_seller: 'You unlocked the laptop',
  unlock_code_generated: 'Unlock code created',
  unlock_code_failed: 'Wrong unlock code entered on the laptop',
  unlocked_by_code: 'Buyer unlocked the laptop with a code',
  hardware_mismatch: 'Laptop hardware changed',
  released: 'Device released',
  enrollment_code_reissued: 'New install code created',
};
