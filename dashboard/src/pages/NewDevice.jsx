import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../lib/api.js';
import { fmtDate, fromLocalInput, inDaysLocal } from '../lib/format.js';
import { CopyCode, ErrorNote, Field } from '../components/ui.jsx';

export default function NewDevice() {
  const navigate = useNavigate();
  const [f, setF] = useState({
    label: '', buyerName: '', buyerPhone: '', serial: '',
    totalPrice: '', initialPayment: '', due: inDaysLocal(30), maxOfflineDays: '14',
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);

  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    const totalPrice = Number(f.totalPrice);
    const initialPayment = Number(f.initialPayment || 0);
    if (!(totalPrice > 0)) return setError('Enter the total price.');
    if (initialPayment < 0 || initialPayment >= totalPrice)
      return setError('The amount paid so far must be less than the total price.');
    if (f.due && new Date(f.due) <= new Date()) return setError('Pick a due date in the future.');
    setBusy(true); setError('');
    try {
      const res = await api.data.createDevice({
        label: f.label.trim(),
        buyerName: f.buyerName.trim() || null,
        buyerPhone: f.buyerPhone.trim() || null,
        serial: f.serial.trim() || null,
        totalPrice, initialPayment,
        lockAfter: fromLocalInput(f.due),
        maxOfflineDays: Number(f.maxOfflineDays) || 14,
      });
      setResult(res);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  if (result) {
    return (
      <div className="max-w-lg">
        <h1 className="text-2xl font-bold tracking-tight">{f.label} is added</h1>
        <p className="mt-2 text-sm leading-relaxed text-muted">
          Enter this install code in the YoLock installer on the laptop before you hand it over. It works once and
          expires on {fmtDate(result.enrollment_expires_at)}. This is the only time it is shown.
        </p>
        <div className="my-5"><CopyCode code={result.enrollment_code} /></div>
        <div className="flex gap-2">
          <button type="button" className="btn btn-primary" onClick={() => navigate(`/devices/${result.device_id}`)}>
            Open laptop
          </button>
          <Link to="/" className="btn btn-quiet">Back to list</Link>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-lg">
      <h1 className="mb-1 text-2xl font-bold tracking-tight">Add a laptop</h1>
      <p className="mb-6 text-sm text-muted">Record the sale. You will get an install code for the laptop.</p>
      <form onSubmit={submit} className="space-y-4">
        <Field label="Laptop">
          <input className="input" required placeholder="HP EliteBook 840 G5" value={f.label} onChange={set('label')} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Buyer name">
            <input className="input" autoComplete="off" value={f.buyerName} onChange={set('buyerName')} />
          </Field>
          <Field label="Buyer phone">
            <input className="input" type="tel" autoComplete="off" value={f.buyerPhone} onChange={set('buyerPhone')} />
          </Field>
        </div>
        <Field label="Serial number" hint="Optional. Helps you identify the laptop if the buyer disputes the sale.">
          <input className="input" value={f.serial} onChange={set('serial')} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Total price (UGX)">
            <input className="input" type="number" inputMode="numeric" min="1" required value={f.totalPrice} onChange={set('totalPrice')} />
          </Field>
          <Field label="Paid so far (UGX)">
            <input className="input" type="number" inputMode="numeric" min="0" value={f.initialPayment} onChange={set('initialPayment')} />
          </Field>
        </div>
        <Field label="Next payment due" hint="The laptop locks itself after this date unless you record a payment and move it forward.">
          <input className="input" type="datetime-local" value={f.due} onChange={set('due')} />
        </Field>
        <details className="rounded-md border border-rule px-3 py-2 text-sm">
          <summary className="cursor-pointer font-medium">Offline limit</summary>
          <div className="mt-3">
            <Field
              label="Lock after this many days without internet"
              hint="If the laptop never connects for this long, it locks anyway. The buyer can still unlock it with a code from you."
            >
              <input className="input" type="number" min="1" max="90" value={f.maxOfflineDays} onChange={set('maxOfflineDays')} />
            </Field>
          </div>
        </details>
        <ErrorNote>{error}</ErrorNote>
        <div className="flex gap-2">
          <button className="btn btn-primary" disabled={busy}>{busy ? 'Adding…' : 'Add laptop'}</button>
          <Link to="/" className="btn btn-quiet">Cancel</Link>
        </div>
      </form>
    </div>
  );
}
