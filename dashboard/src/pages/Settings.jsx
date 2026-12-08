import { useEffect, useState } from 'react';
import { api } from '../lib/api.js';
import { ErrorNote, Field, Spinner, useToast } from '../components/ui.jsx';

export default function Settings() {
  const toast = useToast();
  const [p, setP] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    api.data.getProfile().then(setP).catch((e) => setError(e.message));
  }, []);

  if (!p) return error ? <ErrorNote>{error}</ErrorNote> : <Spinner />;

  const set = (k) => (e) => setP({ ...p, [k]: e.target.value });

  const save = async (e) => {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      await api.data.updateProfile({
        business_name: p.business_name?.trim() || null,
        phone: p.phone?.trim() || null,
        lock_message: p.lock_message?.trim() || null,
      });
      toast('Settings saved');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="max-w-lg">
      <h1 className="mb-1 text-2xl font-bold tracking-tight">Settings</h1>
      <p className="mb-6 text-sm text-muted">This is what your buyers see on a locked laptop.</p>
      <form onSubmit={save} className="space-y-4">
        <Field label="Business name">
          <input className="input" value={p.business_name ?? ''} onChange={set('business_name')} />
        </Field>
        <Field label="Phone number buyers should call">
          <input className="input" type="tel" value={p.phone ?? ''} onChange={set('phone')} />
        </Field>
        <Field label="Message on the lock screen">
          <textarea className="input" rows={3} maxLength={300} value={p.lock_message ?? ''} onChange={set('lock_message')} />
        </Field>

        <div className="rounded-lg bg-ink p-5 text-white" aria-label="Lock screen preview">
          <p className="text-xs text-white/60">Preview of the lock screen</p>
          <p className="mt-3 text-lg font-semibold">This laptop is locked</p>
          <p className="mt-1 text-sm text-white/80">{p.lock_message || 'Your payment is overdue.'}</p>
          <p className="mt-4 text-sm">
            Call {p.business_name || 'the seller'}
            {p.phone ? <> on <span className="font-semibold tabular-nums">{p.phone}</span></> : null}
          </p>
        </div>

        <ErrorNote>{error}</ErrorNote>
        <button className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Save settings'}</button>
      </form>
    </div>
  );
}
