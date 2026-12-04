// src/components/dinner/AdminLogin.js
// Shown in place of any admin page when requireAdmin() fails. Posts the
// operator password to /api/dinner/admin/login, which sets the session
// cookie, then re-runs the page's getServerSideProps.

import { useState } from 'react';
import { useRouter } from 'next/router';
import s from './Admin.module.css';

export default function AdminLogin() {
  const router = useRouter();
  const [password, setPassword] = useState('');
  const [state, setState] = useState({ pending: false, error: null });

  const onSubmit = async (e) => {
    e.preventDefault();
    setState({ pending: true, error: null });
    let res;
    let data = null;
    try {
      res = await fetch('/api/dinner/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ password }),
      });
      try {
        data = await res.json();
      } catch {
        data = null;
      }
    } catch {
      setState({ pending: false, error: 'Network error. Try again.' });
      return;
    }
    if (!res.ok || !data?.ok) {
      const msg =
        res.status === 429
          ? 'Too many attempts. Wait a few minutes before trying again.'
          : res.status === 401 || res.status === 403
            ? 'That password did not work.'
            : data?.error || `Sign in failed (HTTP ${res.status}).`;
      setState({ pending: false, error: msg });
      return;
    }
    setPassword('');
    await router.replace(router.asPath);
    setState({ pending: false, error: null });
  };

  return (
    <div className={`card-panel ${s.login}`}>
      <form className={s.form} onSubmit={onSubmit}>
        <div className={s.field}>
          <label className={s.label} htmlFor="admin-password">
            Operator password
          </label>
          <input
            id="admin-password"
            type="password"
            name="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </div>
        <div className={s.formFoot}>
          <button type="submit" className={`${s.btn} ${s.btnPrimary}`} disabled={state.pending}>
            {state.pending ? 'Signing in...' : 'Sign in'}
          </button>
          <span className={s.status} role="status" aria-live="polite">
            {state.error && <span className={s.statusError}>{state.error}</span>}
          </span>
        </div>
        <p className={s.small}>Sessions last eight hours. This page is not indexed and sends no analytics.</p>
      </form>
    </div>
  );
}
