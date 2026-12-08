import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { groupCode } from '../lib/format.js';

/* ---------- toast ---------- */
const ToastCtx = createContext(() => {});
export const useToast = () => useContext(ToastCtx);

export function ToastProvider({ children }) {
  const [t, setT] = useState(null);
  const timer = useRef();
  const toast = useCallback((message, kind = 'ok') => {
    clearTimeout(timer.current);
    setT({ message, kind });
    timer.current = setTimeout(() => setT(null), kind === 'error' ? 6000 : 3500);
  }, []);
  return (
    <ToastCtx.Provider value={toast}>
      {children}
      <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-4 z-[60] flex justify-center px-4">
        {t && (
          <div
            className={`max-w-md rounded-md px-4 py-3 text-sm font-medium shadow-lg ${
              t.kind === 'error' ? 'bg-lock text-white' : 'bg-ink text-white'
            }`}
          >
            {t.message}
          </div>
        )}
      </div>
    </ToastCtx.Provider>
  );
}

/* ---------- modal (native <dialog>: focus trap + Esc for free) ---------- */
export function Modal({ title, onClose, children }) {
  const ref = useRef();
  useEffect(() => {
    const el = ref.current;
    if (el && !el.open) el.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => e.target === ref.current && onClose()}
      className="m-auto w-[min(32rem,calc(100vw-1.5rem))] rounded-lg bg-card p-0 text-ink shadow-xl backdrop:bg-ink/50"
    >
      <div className="p-5">
        <h2 className="mb-4 text-lg font-semibold">{title}</h2>
        {children}
      </div>
    </dialog>
  );
}

export function ConfirmModal({ title, body, confirmLabel, danger, busy, onConfirm, onClose }) {
  return (
    <Modal title={title} onClose={onClose}>
      <p className="mb-5 text-sm leading-relaxed text-muted">{body}</p>
      <div className="flex justify-end gap-2">
        <button type="button" className="btn btn-quiet" onClick={onClose}>Cancel</button>
        <button type="button" className={`btn ${danger ? 'btn-danger' : 'btn-primary'}`} disabled={busy} onClick={onConfirm}>
          {busy ? 'Working…' : confirmLabel}
        </button>
      </div>
    </Modal>
  );
}

/* ---------- form bits ---------- */
export function Field({ label, hint, children }) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm font-medium">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs leading-snug text-muted">{hint}</span>}
    </label>
  );
}

export function ErrorNote({ children }) {
  if (!children) return null;
  return <p role="alert" className="rounded-md bg-locksoft px-3 py-2 text-sm text-lock">{children}</p>;
}

/* ---------- status ---------- */
const TONE_BADGE = {
  lock: 'bg-locksoft text-lock',
  warn: 'bg-warnsoft text-warn',
  ok: 'bg-oksoft text-ok',
  muted: 'bg-mutedsoft text-muted',
};
export const TONE_STRIPE = {
  lock: 'border-l-lock',
  warn: 'border-l-warn',
  ok: 'border-l-ok',
  muted: 'border-l-rule',
};
const TONE_BAR = { lock: 'bg-lock', warn: 'bg-warn', ok: 'bg-ok', muted: 'bg-muted' };

export function StatusBadge({ status }) {
  return (
    <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold ${TONE_BADGE[status.tone]}`}>
      {status.label}
    </span>
  );
}

export function ProgressRail({ paid, total, tone = 'ok' }) {
  const pct = Math.max(0, Math.min(100, (Number(paid) / Number(total)) * 100));
  return (
    <div
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(pct)}
      aria-label="Share of the price paid"
      className="h-1.5 w-full overflow-hidden rounded-full bg-mutedsoft"
    >
      <div className={`h-full rounded-full ${TONE_BAR[tone]}`} style={{ width: `${pct}%` }} />
    </div>
  );
}

/* ---------- code display ---------- */
export function CopyCode({ code }) {
  const toast = useToast();
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(groupCode(code));
      toast('Code copied');
    } catch {
      toast('Could not copy. Select the code and copy it by hand.', 'error');
    }
  };
  return (
    <div className="flex items-center justify-between gap-3 rounded-md border border-rule bg-paper px-4 py-3">
      <span className="select-all text-2xl font-bold tabular-nums tracking-[0.16em]">{groupCode(code)}</span>
      <button type="button" onClick={copy} className="btn btn-quiet">Copy</button>
    </div>
  );
}

/* ---------- brand ---------- */
export function LockMark({ className = 'h-6 w-6' }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true" fill="none">
      <rect x="3" y="3" width="18" height="18" rx="5" fill="#0F5C63" />
      <path d="M9 11V9.5a3 3 0 0 1 6 0V11" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" />
      <rect x="7.5" y="11" width="9" height="6.5" rx="1.6" fill="#fff" />
    </svg>
  );
}

export function Spinner({ label = 'Loading…' }) {
  return <p className="py-10 text-center text-sm text-muted">{label}</p>;
}
