// /dinner/manage/<token>: update your answers or take your name off the list.
// Editing locks once the guest has been matched (canEdit false), because the
// table was built from those answers. Withdrawing stays possible until they
// have said yes to an offer; after that, cancel lives on the plans page.
//
// Not behind DINNER_ENABLED: the rollback rule keeps withdrawal working.

import { useCallback, useState } from 'react';
import Link from 'next/link';
import DinnerShell from '@/src/components/dinner/DinnerShell';
import TokenState from '@/src/components/dinner/TokenState';
import GuestCard from '@/src/components/dinner/GuestCard';
import PrefsFields, { PREF_FIELD_ORDER, validatePrefs, focusFirstError, previewOf } from '@/src/components/dinner/PrefsFields';
import usePost, { failureText } from '@/src/components/dinner/usePost';
import { tokenPageProps } from '@/src/components/dinner/tokenView';

export const getServerSideProps = (ctx) => tokenPageProps(ctx, 'manage', { gated: false });

const PREF_KEYS = ['segment', 'experience', 'region', 'starter', 'slotIds', 'budget', 'cuisines', 'areas', 'dietary', 'shareRegion', 'shareStarter', 'shareExperience'];

function toForm(reg) {
  const list = (v) => (Array.isArray(v) ? v : []);
  return {
    segment: reg.segment || '',
    experience: reg.experience || '',
    region: reg.region || '',
    starter: reg.starter || '',
    slotIds: list(reg.slotIds),
    budget: reg.budget || '',
    cuisines: list(reg.cuisines),
    areas: list(reg.areas),
    dietary: list(reg.dietary),
    shareRegion: Boolean(reg.shareRegion),
    shareStarter: Boolean(reg.shareStarter),
    shareExperience: Boolean(reg.shareExperience),
    previewApproved: false,
  };
}

function Withdraw({ token, event, onDone }) {
  const [post, req] = usePost('/api/dinner/manage');
  const [confirming, setConfirming] = useState(false);
  async function withdraw() {
    const r = await post({ token, action: 'withdraw' });
    if (r.ok) onDone(r.data.registration);
  }
  return (
    <section className="band" aria-labelledby="dn-withdraw-h">
      <div className="wrap wrap--prose page-body">
        <h2 id="dn-withdraw-h" className="section-label">
          Take my name off the list
        </h2>
        <p className="dn-body">No hard feelings and no reason needed. You will not get any more emails about this dinner.</p>
        {!confirming ? (
          <div className="dn-actions">
            <button type="button" className="btn-ghost dn-btn" onClick={() => setConfirming(true)}>
              Take me off the list
            </button>
          </div>
        ) : (
          <div className="dn-confirm" role="group" aria-labelledby="dn-withdraw-q">
            <p id="dn-withdraw-q" className="dn-body">
              <strong>Sure?</strong> To come back, you would sign up again while signups are open.
            </p>
            <div className="dn-actions">
              <button type="button" className="btn-teal dn-btn" onClick={withdraw} disabled={req.status === 'sending'}>
                {req.status === 'sending' ? 'Removing…' : 'Yes, take me off'}
              </button>
              <button type="button" className="btn-ghost dn-btn" onClick={() => setConfirming(false)}>
                Keep me on
              </button>
            </div>
          </div>
        )}
        <div aria-live="assertive" className="dn-status">
          {req.status === 'error' && (
            <p className="dn-error">
              {req.code === 409
                ? req.error || 'You have already said yes to a table. Use the cancel button in your plans email instead.'
                : failureText(req.code, req.error, event.supportEmail)}
            </p>
          )}
        </div>
      </div>
    </section>
  );
}

function ManageBody({ view, token }) {
  const { event } = view;
  const [registration, setRegistration] = useState(view.registration);
  const [withdrawn, setWithdrawn] = useState(view.withdrawn);
  const [form, setForm] = useState(() => toForm(view.registration));
  const [errors, setErrors] = useState({});
  const [saved, setSaved] = useState(false);
  const [post, req] = usePost('/api/dinner/manage');

  const set = useCallback((name, value) => {
    setForm((f) => ({ ...f, [name]: value }));
    setErrors((prev) => (prev[name] ? { ...prev, [name]: undefined } : prev));
    setSaved(false);
  }, []);

  async function save(e) {
    e.preventDefault();
    const found = validatePrefs(form, event);
    if (Object.keys(found).length) {
      setErrors(found);
      focusFirstError(PREF_FIELD_ORDER, found);
      return;
    }
    const body = { token, action: 'update', firstName: registration.firstName };
    for (const k of PREF_KEYS) body[k] = form[k];
    const r = await post(body);
    if (r.ok) {
      if (r.data.registration) setRegistration(r.data.registration);
      setForm((f) => ({ ...f, previewApproved: false }));
      setSaved(true);
    } else if (r.data?.fields) {
      setErrors(r.data.fields);
      focusFirstError(PREF_FIELD_ORDER, r.data.fields);
    }
  }

  if (withdrawn) {
    return (
      <section className="band">
        <div className="wrap wrap--prose page-head page-body">
          <span className="eyebrow eyebrow--accent">Table for Six, {event.conference}</span>
          <h1 className="page-title page-title--article">You&apos;re off the list.</h1>
          <p className="lede">Done. No more emails about this dinner. Hope we see you at the next one.</p>
          <p className="meta dn-gap">
            Want your details deleted now rather than in 90 days? Email{' '}
            <a href={`mailto:${event.supportEmail}`}>{event.supportEmail}</a>.
          </p>
        </div>
      </section>
    );
  }

  return (
    <>
      <section className="band">
        <div className="wrap page-head">
          <span className="eyebrow eyebrow--accent">Table for Six, {event.conference}</span>
          <h1 className="page-title page-title--article">
            {registration.firstName ? `Your seat, ${registration.firstName}.` : 'Your seat.'}
          </h1>
          <p className="lede">
            {view.canEdit
              ? 'Change anything below until signups close. You are still not committed to anything.'
              : 'You have been matched, so your answers are locked: the table was built from them. Your offer comes in its own email.'}
          </p>
        </div>
      </section>

      {view.canEdit ? (
        <section className="band">
          <div className="wrap wrap--prose page-body">
            <form onSubmit={save} noValidate className="dn-form">
              <PrefsFields event={event} value={form} onChange={set} errors={errors} />
              <div className="dn-submit">
                <button type="submit" className="btn-teal dn-btn" disabled={req.status === 'sending'}>
                  {req.status === 'sending' ? 'Saving…' : 'Save changes'}
                </button>
                <div aria-live="assertive" className="dn-status">
                  {saved && <p className="dn-ok">Saved. Your card and answers are updated.</p>}
                  {req.status === 'error' && <p className="dn-error">{failureText(req.code, req.error, event.supportEmail)}</p>}
                </div>
              </div>
            </form>
          </div>
        </section>
      ) : (
        <section className="band">
          <div className="wrap wrap--prose page-body">
            <h2 className="section-label">Your card</h2>
            <div className="dn-preview-card">
              <GuestCard label="Guest" isYou {...previewOf(registration)} />
            </div>
            <p className="meta dn-gap">Need something changed now? Email {event.supportEmail}.</p>
          </div>
        </section>
      )}

      <Withdraw
        token={token}
        event={event}
        onDone={(reg) => {
          if (reg) setRegistration(reg);
          setWithdrawn(true);
          if (typeof window !== 'undefined') window.scrollTo({ top: 0 });
        }}
      />

      <section>
        <div className="wrap wrap--prose page-body">
          <p className="meta">
            Questions? <a href={`mailto:${event.supportEmail}`}>{event.supportEmail}</a> ·{' '}
            <Link href="/dinner/privacy">Privacy</Link>
          </p>
        </div>
      </section>
    </>
  );
}

export default function DinnerManage({ view, token }) {
  if (view.state !== 'ok') return <TokenState view={view} />;
  return (
    <DinnerShell title="Your seat" isPrivate>
      <ManageBody view={view} token={token} />
    </DinnerShell>
  );
}
