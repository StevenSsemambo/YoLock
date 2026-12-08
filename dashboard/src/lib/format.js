export const ugx = (n) => `UGX ${Math.round(Number(n) || 0).toLocaleString('en-US')}`;

const dateFmt = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const dateTimeFmt = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit',
});

export const fmtDate = (d) => (d ? dateFmt.format(new Date(d)) : 'No due date');
export const fmtDateTime = (d) => (d ? dateTimeFmt.format(new Date(d)) : 'Never');

export function timeAgo(d) {
  if (!d) return 'never';
  const s = Math.max(0, (Date.now() - new Date(d).getTime()) / 1000);
  if (s < 90) return 'just now';
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 48) return `${h} h ago`;
  return `${Math.round(h / 24)} days ago`;
}

// "ABCD2345" -> "ABCD-2345"
export const groupCode = (c) => (c ? `${c.slice(0, 4)}-${c.slice(4)}` : '');

const pad = (n) => String(n).padStart(2, '0');

// Value for <input type="datetime-local">: N days from now at 23:59 local time
export function inDaysLocal(days) {
  const d = new Date(Date.now() + days * 864e5);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T23:59`;
}

export function toLocalInput(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export const fromLocalInput = (v) => (v ? new Date(v).toISOString() : null);
