import { useState } from 'react';
import { api } from '../lib/api.js';
import { isDemo } from '../lib/supabase.js';
import { ErrorNote, Field, LockMark } from '../components/ui.jsx';

export default function Login() {
  const [mode, setMode] = useState('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true); setError(''); setInfo('');
    try {
      if (mode === 'signin') {
        await api.auth.signIn(email.trim(), password);
      } else {
        const { needsConfirmation } = await api.auth.signUp(email.trim(), password);
        if (needsConfirmation) {
          setInfo('Check your email and confirm your address, then sign in.');
          setMode('signin');
        }
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center px-5 py-10">
      <div className="mb-8 flex items-center gap-3 text-brand">
        <LockMark className="h-10 w-10" />
        <h1 className="text-3xl font-bold tracking-tight">YoLock</h1>
      </div>
      <p className="mb-6 text-base text-muted">
        {mode === 'signin' ? 'Sign in to see who owes you and lock laptops from your phone.' : 'Create your seller account.'}
      </p>
      {isDemo && (
        <p className="mb-4 rounded-md bg-warnsoft px-3 py-2 text-sm text-warn">
          Demo mode: any email and password will work.
        </p>
      )}
      <form onSubmit={submit} className="space-y-4">
        <Field label="Email">
          <input className="input" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </Field>
        <Field label="Password" hint={mode === 'signup' ? 'At least 8 characters.' : undefined}>
          <input
            className="input" type="password" required minLength={isDemo ? 1 : 8}
            autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
            value={password} onChange={(e) => setPassword(e.target.value)}
          />
        </Field>
        <ErrorNote>{error}</ErrorNote>
        {info && <p role="status" className="rounded-md bg-oksoft px-3 py-2 text-sm text-ok">{info}</p>}
        <button className="btn btn-primary w-full" disabled={busy}>
          {busy ? 'Please wait…' : mode === 'signin' ? 'Sign in' : 'Create account'}
        </button>
      </form>
      <button
        type="button" className="mt-4 text-sm font-medium text-brand underline-offset-2 hover:underline"
        onClick={() => { setMode(mode === 'signin' ? 'signup' : 'signin'); setError(''); setInfo(''); }}
      >
        {mode === 'signin' ? 'New seller? Create an account' : 'Already have an account? Sign in'}
      </button>
    </div>
  );
}
