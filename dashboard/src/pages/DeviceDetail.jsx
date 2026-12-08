import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../lib/api.js';
import { fmtDate, fmtDateTime, fromLocalInput, inDaysLocal, timeAgo, ugx } from '../lib/format.js';
import { EVENT_LABELS, deviceStatus, owedOn } from '../lib/status.js';
import {
  ConfirmModal, CopyCode, ErrorNote, Field, Modal, ProgressRail, Spinner, StatusBadge, useToast,
} from '../components/ui.jsx';

const STATUS_NOTE = {
  locked: 'The buyer sees your lock screen whenever the laptop is on.',
  overdue: 'The due date has passed. The laptop locks as soon as it checks in, or on its own if it is offline.',
  pending: 'Waiting for the install code to be entered on the laptop. Nothing can be locked until then.',
  paid: 'Fully paid. The laptop can never lock again.',
  released: 'Released. The YoLock software removes itself the next time the laptop connects.',
};

function eventExtra(e) {
  const d = e.detail || {};
  if (e.event === 'payment') return ugx(d.amount);
  if (e.event === 'unlock_code_generated' || e.event === 'unlocked_by_code') return d.extend_days ? `${d.extend_days} days extra` : '';
  if (e.event === 'unlocked_by_seller' && d.extend_days > 0) return `${d.extend_days} days extra`;
  return '';
}

/* ---------- modals ---------- */
function PaymentModal({ device, busy, error, onSubmit, onClose }) {
  const owed = owedOn(device);
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [due, setDue] = useState(inDaysLocal(30));
  const settles = Number(amount) >= owed && Number(amount) > 0;
  return (
    <Modal title="Record a payment" onClose={onClose}>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          onSubmit({ amount: Number(amount), note: note.trim(), newLockAfter: settles ? null : fromLocalInput(due) });
        }}
      >
        <Field label="Amount received (UGX)" hint={`${ugx(owed)} is still owed.`}>
          <input className="input" type="number" inputMode="numeric" min="1" required autoFocus value={amount} onChange={(e) => setAmount(e.target.value)} />
        </Field>
        {settles ? (
          <p className="rounded-md bg-oksoft px-3 py-2 text-sm text-ok">This settles the laptop. It will be marked paid off and can no longer lock.</p>
        ) : (
          <Field label="Next payment due" hint="Moving this date into the future also unlocks the laptop if it is locked.">
            <input className="input" type="datetime-local" value={due} onChange={(e) => setDue(e.target.value)} />
          </Field>
        )}
        <Field label="Note">
          <input className="input" placeholder="Mobile money, cash…" value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
        <ErrorNote>{error}</ErrorNote>
        <div className="flex justify-end gap-2">
          <button type="button" className="btn btn-quiet" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Save payment'}</button>
        </div>
      </form>
    </Modal>
  );
}

function UnlockModal({ device, overdue, busy, error, onSubmit, onClose }) {
  const [days, setDays] = useState('3');
  return (
    <Modal title={`Unlock ${device.label}?`} onClose={onClose}>
      <form
        className="space-y-4"
        onSubmit={(e) => { e.preventDefault(); onSubmit(overdue ? Number(days) : 0); }}
      >
        {overdue ? (
          <Field label="Give the buyer this many extra days" hint="The due date has passed, so the laptop would lock again straight away without more time.">
            <input className="input" type="number" min="1" max="60" required value={days} onChange={(e) => setDays(e.target.value)} />
          </Field>
        ) : (
          <p className="text-sm leading-relaxed text-muted">The laptop unlocks the next time it connects to the internet, usually within a minute.</p>
        )}
        <ErrorNote>{error}</ErrorNote>
        <div className="flex justify-end gap-2">
          <button type="button" className="btn btn-quiet" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" disabled={busy}>{busy ? 'Working…' : 'Unlock laptop'}</button>
        </div>
      </form>
    </Modal>
  );
}

function CodeModal({ device, onClose }) {
  const [days, setDays] = useState('3');
  const [res, setRes] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const create = async () => {
    setBusy(true); setError('');
    try {
      setRes(await api.data.generateUnlockCode({ id: device.id, extendDays: Number(days), validHours: 48 }));
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  };
  return (
    <Modal title="Create an unlock code" onClose={onClose}>
      {res ? (
        <div className="space-y-4">
          <CopyCode code={res.code} />
          <p className="text-sm leading-relaxed text-muted">
            Read this to the buyer. It works once, only on this laptop, and expires {fmtDateTime(res.expires_at)}.
            It gives them {res.extend_days} more days. Creating a new code cancels this one.
          </p>
          <div className="flex justify-end"><button className="btn btn-primary" onClick={onClose}>Done</button></div>
        </div>
      ) : (
        <div className="space-y-4">
          <p className="text-sm leading-relaxed text-muted">
            Use a code when you have agreed a payment plan with the buyer and want them to unlock the laptop themselves.
          </p>
          <Field label="Extra days it gives">
            <select className="input" value={days} onChange={(e) => setDays(e.target.value)}>
              <option value="3">3 days</option>
              <option value="7">7 days</option>
              <option value="14">14 days</option>
            </select>
          </Field>
          <ErrorNote>{error}</ErrorNote>
          <div className="flex justify-end gap-2">
            <button type="button" className="btn btn-quiet" onClick={onClose}>Cancel</button>
            <button className="btn btn-primary" disabled={busy} onClick={create}>{busy ? 'Creating…' : 'Create code'}</button>
          </div>
        </div>
      )}
    </Modal>
  );
}

function InstallCodeModal({ device, onClose }) {
  const [res, setRes] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const create = async () => {
    setBusy(true); setError('');
    try { setRes(await api.data.reissueEnrollmentCode(device.id)); }
    catch (e) { setError(e.message); } finally { setBusy(false); }
  };
  return (
    <Modal title="New install code" onClose={onClose}>
      {res ? (
        <div className="space-y-4">
          <CopyCode code={res.enrollment_code} />
          <p className="text-sm leading-relaxed text-muted">
            Enter it in the YoLock installer. It works once and expires {fmtDate(res.enrollment_expires_at)}.
          </p>
          <div className="flex justify-end"><button className="btn btn-primary" onClick={onClose}>Done</button></div>
        </div>
      ) : (
        <div className="space-y-4">
          <p className="text-sm leading-relaxed text-muted">
            Use this to reinstall YoLock on this laptop, for example after Windows was reset. Any earlier install code stops working.
          </p>
          <ErrorNote>{error}</ErrorNote>
          <div className="flex justify-end gap-2">
            <button type="button" className="btn btn-quiet" onClick={onClose}>Cancel</button>
            <button className="btn btn-primary" disabled={busy} onClick={create}>{busy ? 'Creating…' : 'Create code'}</button>
          </div>
        </div>
      )}
    </Modal>
  );
}

/* ---------- page ---------- */
export default function DeviceDetail() {
  const { id } = useParams();
  const toast = useToast();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [modal, setModal] = useState(null);
  const [busy, setBusy] = useState(false);
  const [modalError, setModalError] = useState('');

  const load = useCallback(async () => {
    try { setData(await api.data.getDevice(id)); setError(''); }
    catch (e) { setError(e.message); }
  }, [id]);

  useEffect(() => {
    load();
    window.addEventListener('focus', load);
    return () => window.removeEventListener('focus', load);
  }, [load]);

  const close = () => { setModal(null); setModalError(''); };

  const run = async (fn, message) => {
    setBusy(true); setModalError('');
    try { await fn(); await load(); close(); toast(message); }
    catch (e) { setModalError(e.message); }
    finally { setBusy(false); }
  };

  if (error && !data) return <div className="space-y-3"><ErrorNote>{error}</ErrorNote><Link to="/" className="btn btn-quiet">Back to list</Link></div>;
  if (!data) return <Spinner />;

  const { device: d, payments, events } = data;
  const s = deviceStatus(d);
  const owed = owedOn(d);
  const isLive = d.status === 'active' || d.status === 'locked';
  const isLocked = s.key === 'locked' || s.key === 'overdue';
  const phone = d.buyer_phone ? d.buyer_phone.replace(/\s+/g, '') : null;

  return (
    <div className="max-w-2xl">
      <Link to="/" className="text-sm font-medium text-brand hover:underline">All laptops</Link>

      <header className="mt-3">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <h1 className="text-2xl font-bold tracking-tight">{d.label}</h1>
          <StatusBadge status={s} />
        </div>
        <p className="mt-1 text-sm text-muted">
          {d.buyer_name || 'No buyer name'}
          {phone && <> · <a className="font-medium text-brand hover:underline" href={`tel:${phone}`}>{d.buyer_phone}</a></>}
        </p>
        {STATUS_NOTE[s.key] && <p className="mt-3 text-sm leading-relaxed">{STATUS_NOTE[s.key]}</p>}
      </header>

      {d.hardware_mismatch && (
        <p className="mt-4 rounded-md bg-warnsoft px-3 py-2 text-sm text-warn">
          This laptop reported different hardware than when YoLock was installed. The software may have been moved to another machine.
        </p>
      )}

      <section className="mt-6 rounded-md border border-rule bg-card p-4" aria-label="Balance">
        <div className="flex items-end justify-between gap-3">
          <div>
            <p className="text-sm text-muted">Still owed</p>
            <p className="whitespace-nowrap text-2xl font-bold tabular-nums tracking-tight sm:text-3xl">{ugx(owed)}</p>
          </div>
          <p className="text-right text-sm text-muted tabular-nums">
            {ugx(d.amount_paid)} of {ugx(d.total_price)} paid
          </p>
        </div>
        <div className="mt-3"><ProgressRail paid={d.amount_paid} total={d.total_price} tone={s.tone} /></div>
        {d.status !== 'paid_off' && d.status !== 'released' && (
          <p className="mt-3 text-sm text-muted">Locks itself after <span className="font-medium text-ink">{fmtDate(d.lock_after)}</span></p>
        )}
      </section>

      <section className="mt-4 flex flex-wrap gap-2" aria-label="Actions">
        {d.status !== 'released' && d.status !== 'paid_off' && (
          <button className="btn btn-primary" onClick={() => setModal('payment')}>Record payment</button>
        )}
        {isLive && (isLocked
          ? <button className="btn btn-quiet" onClick={() => setModal('unlock')}>Unlock</button>
          : <button className="btn btn-danger" onClick={() => setModal('lock')}>Lock now</button>)}
        {isLive && <button className="btn btn-quiet" onClick={() => setModal('code')}>Create unlock code</button>}
        {d.status !== 'released' && (
          <button className="btn btn-quiet" onClick={() => setModal('install')}>
            {d.status === 'pending' ? 'Get a new install code' : 'Reinstall code'}
          </button>
        )}
        {(d.status === 'paid_off' || d.status === 'active' || d.status === 'locked') && (
          <button className={`btn ${d.status === 'paid_off' ? 'btn-primary' : 'btn-quiet'}`} onClick={() => setModal('release')}>
            Release laptop
          </button>
        )}
      </section>

      <section className="mt-8">
        <h2 className="mb-2 text-sm font-semibold text-muted">Payments ({payments.length})</h2>
        {payments.length === 0 ? <p className="text-sm text-muted">No payments recorded yet.</p> : (
          <ul className="divide-y divide-rule rounded-md border border-rule bg-card">
            {payments.map((p) => (
              <li key={p.id} className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
                <div>
                  <p className="font-medium tabular-nums">{ugx(p.amount)}</p>
                  {p.note && <p className="text-xs text-muted">{p.note}</p>}
                </div>
                <p className="text-xs text-muted">{fmtDateTime(p.paid_at)}</p>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="mt-8">
        <h2 className="mb-2 text-sm font-semibold text-muted">Activity</h2>
        <ol className="space-y-3 border-l border-rule pl-4">
          {events.map((e) => (
            <li key={e.id} className="text-sm">
              <p className="font-medium">
                {EVENT_LABELS[e.event] || e.event}
                {eventExtra(e) && <span className="font-normal text-muted"> ({eventExtra(e)})</span>}
              </p>
              <p className="text-xs text-muted">{fmtDateTime(e.created_at)}</p>
            </li>
          ))}
        </ol>
      </section>

      <details className="mt-8 rounded-md border border-rule bg-card px-4 py-3 text-sm">
        <summary className="cursor-pointer font-medium">Laptop details</summary>
        <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
          <dt className="text-muted">Last seen online</dt><dd>{timeAgo(d.last_seen_at)}</dd>
          <dt className="text-muted">Computer name</dt><dd>{d.hostname || 'Not installed yet'}</dd>
          <dt className="text-muted">Serial number</dt><dd>{d.serial_number || 'Not recorded'}</dd>
          <dt className="text-muted">YoLock version</dt><dd>{d.agent_version || 'Not installed yet'}</dd>
          <dt className="text-muted">Offline limit</dt><dd>{d.max_offline_days} days</dd>
          <dt className="text-muted">Added</dt><dd>{fmtDate(d.created_at)}</dd>
        </dl>
      </details>

      {modal === 'payment' && (
        <PaymentModal
          device={d} busy={busy} error={modalError} onClose={close}
          onSubmit={(v) => run(() => api.data.recordPayment({ id: d.id, ...v }), 'Payment recorded')}
        />
      )}
      {modal === 'lock' && (
        <ConfirmModal
          title={`Lock ${d.label}?`} danger confirmLabel="Lock laptop" busy={busy} onClose={close}
          body="The laptop shows your lock screen the next time it connects to the internet, usually within a minute. You can unlock it again at any time."
          onConfirm={() => run(() => api.data.setLock({ id: d.id, lock: true }), 'Laptop will lock')}
        />
      )}
      {modal === 'unlock' && (
        <UnlockModal
          device={d} overdue={s.key === 'overdue'} busy={busy} error={modalError} onClose={close}
          onSubmit={(extendDays) => run(() => api.data.setLock({ id: d.id, lock: false, extendDays }), 'Laptop will unlock')}
        />
      )}
      {modal === 'code' && <CodeModal device={d} onClose={() => { close(); load(); }} />}
      {modal === 'install' && <InstallCodeModal device={d} onClose={() => { close(); load(); }} />}
      {modal === 'release' && (
        <ConfirmModal
          title={`Release ${d.label}?`} danger confirmLabel="Release laptop" busy={busy} onClose={close}
          body="YoLock removes itself from the laptop the next time it connects, and you will no longer be able to lock it. Do this once the buyer has paid in full or the laptop is back with you. This cannot be undone."
          onConfirm={() => run(() => api.data.releaseDevice(d.id), 'Laptop released')}
        />
      )}
    </div>
  );
}
