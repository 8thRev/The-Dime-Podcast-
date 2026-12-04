// src/components/dinner/AdminAction.js
// The one way the admin console changes anything: POST /api/dinner/admin/action
// with the CSRF token the page got from requireAdmin(), then re-run
// getServerSideProps with router.replace(router.asPath) so what is on screen
// is what the store holds. No admin component keeps its own copy of server
// state.
//
// Three exports share one request path:
//   useAdminAction()   the hook, for anything custom (reveal contact, copy)
//   <AdminAction>      a button, optionally with a two-step inline confirm
//   <AdminActionForm>  a form whose fields become the action's arguments
//
// csrf and eventId come from props, or from <AdminContext.Provider> on the
// page so every section does not have to thread them through.

import { createContext, useCallback, useContext, useId, useState } from 'react';
import { useRouter } from 'next/router';
import s from './Admin.module.css';

export const AdminContext = createContext({ csrf: '', eventId: null, timezone: 'UTC' });

function describeError(status, data) {
  if (status === 401 || status === 403) return 'Your session has expired. Reload the page and sign in again.';
  if (status === 429) return 'Too many requests. Wait a minute and try again.';
  if (data && typeof data.error === 'string' && data.error) return data.error;
  if (status === 404) return 'Not found. It may have been removed; reload the page.';
  if (status === 409) return 'That conflicts with the current state. Reload and check.';
  return `The action failed (HTTP ${status || 'network'}).`;
}

export function useAdminAction({ csrf: csrfProp, eventId: eventIdProp } = {}) {
  const ctx = useContext(AdminContext);
  const csrf = csrfProp ?? ctx.csrf;
  const eventId = eventIdProp === undefined ? ctx.eventId : eventIdProp;
  const router = useRouter();
  const [state, setState] = useState({ pending: false, error: null, fields: null, ok: false });

  const run = useCallback(
    async (action, args = {}, { refresh = true } = {}) => {
      setState({ pending: true, error: null, fields: null, ok: false });
      let res;
      let data = null;
      try {
        res = await fetch('/api/dinner/admin/action', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify({ csrf, ...(eventId ? { eventId } : {}), action, ...args }),
        });
        try {
          data = await res.json();
        } catch {
          data = null;
        }
      } catch {
        setState({ pending: false, error: 'Network error. Nothing was changed on this side; try again.', fields: null, ok: false });
        return null;
      }
      if (!res.ok || !data || data.ok !== true) {
        setState({ pending: false, error: describeError(res.status, data), fields: data?.fields || null, ok: false });
        return null;
      }
      if (refresh) {
        try {
          await router.replace(router.asPath, undefined, { scroll: false });
        } catch {
          // A failed refresh is not a failed action; the next load shows it.
        }
      }
      setState({ pending: false, error: null, fields: null, ok: true });
      return data;
    },
    [csrf, eventId, router],
  );

  const reset = useCallback(() => setState({ pending: false, error: null, fields: null, ok: false }), []);
  return { ...state, run, reset };
}

export function ActionStatus({ pending, error, fields, ok, doneText = 'Done.' }) {
  return (
    <span className={s.status} role="status" aria-live="polite">
      {pending && 'Working...'}
      {!pending && error && (
        <span className={s.statusError}>
          {error}
          {fields && Object.keys(fields).length > 0 && (
            <span className={s.fieldErrors}>
              {Object.entries(fields).map(([k, v]) => (
                <span key={k}>
                  {k}: {String(v)}
                </span>
              ))}
            </span>
          )}
        </span>
      )}
      {!pending && !error && ok && <span className={s.statusOk}>{doneText}</span>}
    </span>
  );
}

// A button. `confirm` is the question shown before the action runs, inline,
// with explicit Yes and Cancel buttons (window.confirm is easy to dismiss by
// reflex and is invisible to some assistive tech).
export default function AdminAction({
  action,
  args,
  label,
  confirm,
  confirmLabel,
  variant = 'default',
  refresh = true,
  doneText,
  onResult,
  disabled = false,
  csrf,
  eventId,
  small = false,
}) {
  const { run, pending, error, fields, ok } = useAdminAction({ csrf, eventId });
  const [asking, setAsking] = useState(false);
  const btnClass = [s.btn, variant === 'primary' && s.btnPrimary, variant === 'danger' && s.btnDanger, small && s.btnSmall]
    .filter(Boolean)
    .join(' ');

  const go = async () => {
    setAsking(false);
    const data = await run(action, typeof args === 'function' ? args() : args || {}, { refresh });
    if (data && onResult) onResult(data);
  };

  return (
    <span className={s.actionWrap}>
      {!asking && (
        <button type="button" className={btnClass} disabled={disabled || pending} onClick={() => (confirm ? setAsking(true) : go())}>
          {pending ? 'Working...' : label}
        </button>
      )}
      {asking && (
        <span className={s.confirm} role="group" aria-label="Confirm action">
          <span className={s.confirmText}>{confirm}</span>
          <button type="button" className={[s.btn, variant === 'danger' ? s.btnDanger : s.btnPrimary, small && s.btnSmall].filter(Boolean).join(' ')} onClick={go}>
            {confirmLabel || `Yes, ${label.toLowerCase()}`}
          </button>
          <button type="button" className={[s.btn, small && s.btnSmall].filter(Boolean).join(' ')} onClick={() => setAsking(false)}>
            Cancel
          </button>
        </span>
      )}
      <ActionStatus pending={false} error={error} fields={fields} ok={ok} doneText={doneText} />
    </span>
  );
}

// A form. `toArgs(formData, formElement)` returns the action's arguments, or
// a string to show as a validation message without sending anything.
export function AdminActionForm({
  action,
  toArgs,
  submitLabel,
  confirm,
  children,
  onResult,
  resetOnSuccess = false,
  refresh = true,
  doneText = 'Saved.',
  variant = 'primary',
  csrf,
  eventId,
  className,
}) {
  const { run, pending, error, fields, ok, reset } = useAdminAction({ csrf, eventId });
  const [localError, setLocalError] = useState(null);
  // With `confirm`, the first submit parks the arguments here and shows an
  // inline Yes / Cancel; only Yes sends them.
  const [parked, setParked] = useState(null);
  const id = useId();
  const btn = [s.btn, variant === 'danger' ? s.btnDanger : s.btnPrimary].join(' ');

  const send = async (args, form) => {
    setParked(null);
    const data = await run(action, args, { refresh });
    if (data) {
      if (resetOnSuccess && form) form.reset();
      if (onResult) onResult(data);
    }
  };

  const onSubmit = async (e) => {
    e.preventDefault();
    const form = e.currentTarget;
    setLocalError(null);
    reset();
    const args = toArgs ? toArgs(new FormData(form), form) : Object.fromEntries(new FormData(form));
    if (typeof args === 'string') {
      setLocalError(args);
      return;
    }
    if (confirm) {
      setParked({ args, form });
      return;
    }
    await send(args, form);
  };

  return (
    <form className={[s.form, className].filter(Boolean).join(' ')} onSubmit={onSubmit} aria-describedby={`${id}-status`}>
      {children}
      <div className={s.formFoot}>
        {!parked && (
          <button type="submit" className={btn} disabled={pending}>
            {pending ? 'Working...' : submitLabel}
          </button>
        )}
        {parked && (
          <span className={s.confirm} role="group" aria-label="Confirm action">
            <span className={s.confirmText}>{confirm}</span>
            <button type="button" className={btn} onClick={() => send(parked.args, parked.form)}>
              Yes, {submitLabel.toLowerCase()}
            </button>
            <button type="button" className={s.btn} onClick={() => setParked(null)}>
              Cancel
            </button>
          </span>
        )}
        <span id={`${id}-status`}>
          <ActionStatus pending={pending} error={localError || error} fields={localError ? null : fields} ok={ok} doneText={doneText} />
        </span>
      </div>
    </form>
  );
}
