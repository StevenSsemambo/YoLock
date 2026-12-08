import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api.js';
import { fmtDate, timeAgo, ugx } from '../lib/format.js';
import { GROUPS, deviceStatus, owedOn } from '../lib/status.js';
import { ErrorNote, ProgressRail, Spinner, StatusBadge, TONE_STRIPE } from '../components/ui.jsx';

function DeviceRow({ d }) {
  const s = deviceStatus(d);
  const owed = owedOn(d);
  return (
    <Link
      to={`/devices/${d.id}`}
      className={`block rounded-md border border-rule border-l-4 bg-card px-4 py-3 hover:bg-white ${TONE_STRIPE[s.tone]}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate font-semibold">{d.label}</p>
          <p className="truncate text-sm text-muted">{d.buyer_name || 'No buyer name'}</p>
        </div>
        <p className="shrink-0 text-right text-sm font-semibold tabular-nums">
          {owed > 0 ? ugx(owed) : 'Settled'}
          {owed > 0 && <span className="block text-xs font-normal text-muted">still owed</span>}
        </p>
      </div>
      <div className="mt-3"><ProgressRail paid={d.amount_paid} total={d.total_price} tone={s.tone} /></div>
      <div className="mt-2 flex items-center justify-between gap-3 text-xs text-muted">
        <StatusBadge status={s} />
        <span className="text-right">
          {s.key === 'pending' ? 'Not installed yet'
            : s.key === 'paid' || s.key === 'released' ? `Seen ${timeAgo(d.last_seen_at)}`
            : `Due ${fmtDate(d.lock_after)}, seen ${timeAgo(d.last_seen_at)}`}
        </span>
      </div>
    </Link>
  );
}

export default function Devices() {
  const [devices, setDevices] = useState(null);
  const [error, setError] = useState('');
  const [q, setQ] = useState('');

  const load = useCallback(() => {
    api.data.listDevices().then((d) => { setDevices(d); setError(''); }).catch((e) => setError(e.message));
  }, []);

  useEffect(() => {
    load();
    window.addEventListener('focus', load);
    return () => window.removeEventListener('focus', load);
  }, [load]);

  const { groups, owed, openCount, attention } = useMemo(() => {
    const term = q.trim().toLowerCase();
    const shown = (devices ?? []).filter((d) =>
      !term || [d.label, d.buyer_name, d.buyer_phone, d.serial_number].some((v) => v && v.toLowerCase().includes(term)));
    const withStatus = shown.map((d) => ({ d, s: deviceStatus(d) }));
    const groups = GROUPS.map((g) => ({
      ...g,
      items: withStatus
        .filter(({ s }) => g.ranks.includes(s.rank))
        .sort((a, b) => a.s.rank - b.s.rank || new Date(a.d.lock_after || 0) - new Date(b.d.lock_after || 0))
        .map(({ d }) => d),
    })).filter((g) => g.items.length);
    const all = (devices ?? []).map((d) => ({ d, s: deviceStatus(d) }));
    const open = all.filter(({ s }) => s.rank < 5);
    return {
      groups,
      owed: open.reduce((sum, { d }) => sum + owedOn(d), 0),
      openCount: open.length,
      attention: all.filter(({ s }) => s.rank <= 1).length,
    };
  }, [devices, q]);

  if (error && !devices) return <ErrorNote>{error}</ErrorNote>;
  if (!devices) return <Spinner />;

  return (
    <div>
      {devices.length > 0 && (
        <section className="mb-6">
          <h1 className="text-2xl font-bold leading-tight tracking-tight">
            {owed > 0 ? `${ugx(owed)} is still owed to you` : 'Nobody owes you anything'}
          </h1>
          <p className="mt-1 text-sm text-muted">
            across {openCount} {openCount === 1 ? 'laptop' : 'laptops'}
            {attention > 0 ? `. ${attention} ${attention === 1 ? 'is' : 'are'} locked or overdue.` : '.'}
          </p>
        </section>
      )}

      <div className="mb-5 flex gap-2">
        <input
          className="input flex-1" type="search" placeholder="Search laptops or buyers"
          aria-label="Search devices" value={q} onChange={(e) => setQ(e.target.value)}
        />
        <Link to="/devices/new" className="btn btn-primary shrink-0">Add laptop</Link>
      </div>

      <ErrorNote>{error}</ErrorNote>

      {devices.length === 0 ? (
        <div className="rounded-md border border-dashed border-rule px-5 py-10 text-center">
          <p className="font-semibold">No laptops yet</p>
          <p className="mx-auto mt-1 max-w-xs text-sm text-muted">
            Add the first laptop you sold on credit. You will get a code to enter in the YoLock installer.
          </p>
          <Link to="/devices/new" className="btn btn-primary mt-4">Add your first laptop</Link>
        </div>
      ) : groups.length === 0 ? (
        <p className="py-8 text-center text-sm text-muted">No laptop matches “{q}”.</p>
      ) : (
        <div className="space-y-7">
          {groups.map((g) => (
            <section key={g.id} aria-labelledby={`g-${g.id}`}>
              <h2 id={`g-${g.id}`} className="mb-2 text-sm font-semibold text-muted">
                {g.title} ({g.items.length})
              </h2>
              <div className="space-y-2">{g.items.map((d) => <DeviceRow key={d.id} d={d} />)}</div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
