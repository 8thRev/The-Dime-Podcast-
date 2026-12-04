// src/components/dinner/SignupForm.js
// "Save me a seat." An expression of interest, not a commitment: nothing here
// books a table or promises a seat, and the copy says so next to the button.
//
// Posts JSON to /api/dinner/signup (docs/table-for-six.md). The route answers
// the same way for a new and a repeat email, so this page never learns, and
// never says, whether someone already signed up.
//
// The first name and email are private: they are for our emails only and are
// never on the card. Analytics gets one event, with no parameters.

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/router';
import { HONEYPOT_FIELD, HONEYPOT_LABEL, FILL_TIME_FIELD } from '@/lib/formSpam';
import { track } from '@/lib/analytics';
import PrefsFields, { EMPTY_PREFS, PREF_FIELD_ORDER, validatePrefs, focusFirstError, CheckRow } from './PrefsFields';

const FIELD_ORDER = ['firstName', 'email', 'ageAttest', ...PREF_FIELD_ORDER, 'transactionalConsent'];
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function SignupForm({ event }) {
  const router = useRouter();
  const [form, setForm] = useState({
    firstName: '',
    email: '',
    ageAttest: false,
    transactionalConsent: false,
    ...EMPTY_PREFS,
    // A single option needs no choosing.
    slotIds: event.slots.length === 1 ? [event.slots[0].id] : [],
    [HONEYPOT_FIELD]: '',
  });
  const [errors, setErrors] = useState({});
  const [status, setStatus] = useState('idle'); // idle | sending | error
  const [message, setMessage] = useState('');
  const mountedAt = useRef(null);
  useEffect(() => {
    mountedAt.current = Date.now();
  }, []);

  const set = useCallback((name, value) => {
    setForm((f) => ({ ...f, [name]: value }));
    setErrors((prev) => (prev[name] ? { ...prev, [name]: undefined } : prev));
  }, []);

  function validate() {
    const found = validatePrefs(form, event);
    if (!form.firstName.trim()) found.firstName = 'What should we call you in our emails?';
    else if (form.firstName.trim().length > 60) found.firstName = 'Just a first name is plenty.';
    if (!EMAIL_RE.test(form.email.trim())) found.email = 'Enter an email address we can reach you at.';
    if (!form.ageAttest) found.ageAttest = 'Dinners are 21 and over.';
    if (!form.transactionalConsent) found.transactionalConsent = 'We need to email you to make this work.';
    return found;
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (status === 'sending') return;
    const found = validate();
    if (Object.keys(found).length) {
      setErrors(found);
      setStatus('error');
      setMessage(`A few things need a look (${Object.keys(found).length}). The first one is selected.`);
      focusFirstError(FIELD_ORDER, found);
      return;
    }
    setErrors({});
    setStatus('sending');
    setMessage('');
    try {
      const res = await fetch('/api/dinner/signup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          eventSlug: event.slug,
          firstName: form.firstName.trim(),
          email: form.email.trim(),
          ageAttest: true,
          segment: form.segment,
          experience: form.experience || undefined,
          region: form.region || undefined,
          starter: form.starter.trim() || undefined,
          slotIds: form.slotIds,
          budget: form.budget,
          cuisines: form.cuisines,
          areas: form.areas,
          dietary: form.dietary,
          shareRegion: form.shareRegion,
          shareStarter: form.shareStarter,
          shareExperience: form.shareExperience,
          previewApproved: true,
          transactionalConsent: true,
          [HONEYPOT_FIELD]: form[HONEYPOT_FIELD],
          [FILL_TIME_FIELD]: mountedAt.current === null ? null : Date.now() - mountedAt.current,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        // No parameters: nothing typed here is safe to send.
        track('dinner_signup');
        router.push(`/dinner/joined?event=${encodeURIComponent(event.slug)}`);
        return;
      }
      if (data.fields && typeof data.fields === 'object') {
        setErrors(data.fields);
        focusFirstError(FIELD_ORDER, data.fields);
      }
      setStatus('error');
      setMessage(
        res.status === 409
          ? 'Signups for this dinner just closed. Sorry about that.'
          : res.status === 429
            ? 'That was a lot of tries in a row. Give it a minute and send it again.'
            : data.error || 'That did not go through. Check the highlighted fields and try again.'
      );
    } catch {
      setStatus('error');
      setMessage(`We could not reach the server. Your answers are still here, so try again in a moment, or email ${event.supportEmail}.`);
    }
  }

  const fieldProps = (name) => ({
    id: `dn-${name}`,
    name,
    value: form[name],
    onChange: (e) => set(name, e.target.value),
    'aria-invalid': errors[name] ? 'true' : undefined,
    'aria-describedby': [`dn-${name}-hint`, errors[name] ? `dn-${name}-error` : null].filter(Boolean).join(' '),
    'aria-required': 'true',
    className: 'dn-input',
  });

  return (
    // method/action keep a pre-hydration submit off the URL: a GET would put
    // the email in the query string, and the query string in analytics.
    <form method="post" action="/api/dinner/signup" onSubmit={handleSubmit} noValidate className="dn-form">
      <div className="dn-step">
        <h2 className="section-label">Just for us</h2>
        <p className="dn-body">Your name and email are for our emails only. They are never on your card.</p>
        <div className="dn-field">
          <label className="dn-legend" htmlFor="dn-firstName">
            First name
          </label>
          <p id="dn-firstName-hint" className="dn-hint">
            So our emails do not start with &ldquo;Hi there.&rdquo;
          </p>
          <input {...fieldProps('firstName')} type="text" autoComplete="given-name" maxLength={60} />
          {errors.firstName && <p id="dn-firstName-error" className="dn-error">{errors.firstName}</p>}
        </div>
        <div className="dn-field">
          <label className="dn-legend" htmlFor="dn-email">
            Email
          </label>
          <p id="dn-email-hint" className="dn-hint">
            We send a link to confirm it. Everything else happens by email, no account needed.
          </p>
          <input {...fieldProps('email')} type="email" autoComplete="email" inputMode="email" maxLength={254} />
          {errors.email && <p id="dn-email-error" className="dn-error">{errors.email}</p>}
        </div>
        <CheckRow name="ageAttest" checked={form.ageAttest} onChange={set} error={errors.ageAttest}>
          I am 21 or older.
        </CheckRow>
      </div>

      <PrefsFields event={event} value={form} onChange={set} errors={errors} />

      <div className="dn-step">
        <h2 className="section-label">Emails</h2>
        <CheckRow
          name="transactionalConsent"
          checked={form.transactionalConsent}
          onChange={set}
          error={errors.transactionalConsent}
          hint="Confirm your email, your dinner offer, your plans and a reminder, plus one short feedback email after. No newsletter, no marketing, and we delete your details about 90 days after the dinner."
        >
          Email me about this dinner.
        </CheckRow>
      </div>

      {/* Honeypot: off-screen, named so autofill and agents leave it alone.
          See lib/formSpam.js. */}
      <div aria-hidden="true" className="dn-hp">
        <label>
          {HONEYPOT_LABEL}
          <input
            type="text"
            name={HONEYPOT_FIELD}
            tabIndex={-1}
            autoComplete="off"
            value={form[HONEYPOT_FIELD]}
            onChange={(e) => set(HONEYPOT_FIELD, e.target.value)}
          />
        </label>
      </div>

      <div className="dn-submit">
        <button type="submit" className="btn-teal dn-btn" disabled={status === 'sending'}>
          {status === 'sending' ? 'Saving your seat…' : 'Save me a seat.'}
        </button>
        <p className="meta">Not a commitment. You decide once you see who is coming.</p>
        <div aria-live="assertive" className="dn-status">
          {status === 'error' && message && <p className="dn-error">{message}</p>}
        </div>
      </div>
    </form>
  );
}
