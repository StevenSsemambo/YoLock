import { Link, NavLink, Outlet } from 'react-router-dom';
import { LockMark } from './ui.jsx';
import { isDemo } from '../lib/supabase.js';

const navClass = ({ isActive }) =>
  `rounded-md px-3 py-2 text-sm font-medium ${isActive ? 'bg-mutedsoft text-ink' : 'text-muted hover:text-ink'}`;

export default function Layout({ onSignOut }) {
  return (
    <div className="mx-auto flex min-h-dvh max-w-3xl flex-col px-4 pb-20">
      {isDemo && (
        <p className="-mx-4 bg-warnsoft px-4 py-2 text-center text-xs text-warn">
          Demo mode. This data lives in your browser only. Add your Supabase keys to go live.
        </p>
      )}
      <header className="flex items-center justify-between gap-2 py-4">
        <Link to="/" className="flex items-center gap-2 text-xl font-bold tracking-tight text-brand">
          <LockMark className="h-7 w-7" /> YoLock
        </Link>
        <nav className="flex items-center">
          <NavLink to="/" end className={navClass}>Devices</NavLink>
          <NavLink to="/settings" className={navClass}>Settings</NavLink>
          <button type="button" onClick={onSignOut} className="rounded-md px-3 py-2 text-sm font-medium text-muted hover:text-ink">
            Sign out
          </button>
        </nav>
      </header>
      <main className="flex-1">
        <Outlet />
      </main>
    </div>
  );
}
