// src/components/dinner/SurveyForm.js
// The #120 post-dinner survey. Six questions with the exact labels from
// SURVEY in lib/dinner/options.js, two separate optional consent boxes that
// start unchecked, and no payment or willingness-to-pay question.
//
// Skip logic: "No" to attendance shows an optional reason and hides the
// experience questions (2 to 5). Their answers are dropped from the payload,
// so a guest who changes Yes to No cannot leave stale experience answers.

import { useId, useState } from 'react';
import { SURVEY, CONSENTS, COMMENT_MAX } from '@/lib/dinner/options';
import s from './Survey.module.css';

function SurveyChoice({ name, num, legend, options, value, onChange, optional = true, twoCol = false }) {
  return (
    <fieldset className={s.q}>
      <legend className={s.legend}>
        {num && <span className={s.qNum}>{num}</span>}
        {legend}
        {optional && <span className={s.optional}>optional</span>}
      </legend>
      <div className={`${s.options} ${twoCol ? s.options2 : ''}`}>
        {options.map((o) => (
          <label key={o.value} className={`${s.option} ${value === o.value ? s.optionChecked : ''}`}>
            <input type="radio" name={name} value={o.value} checked={value === o.value} onChange={() => onChange(o.value)} required={!optional} />
            {o.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function SurveyText({ id, label, value, onChange, max, rows = 3 }) {
  return (
    <div className={s.field}>
      <label className={s.label} htmlFor={id}>
        {label} <span className={s.optional}>optional</span>
      </label>
      <textarea id={id} className={s.textarea} rows={rows} maxLength={max} value={value} onChange={(e) => onChange(e.target.value)} aria-describedby={`${id}-count`} />
      <span className={s.counter} id={`${id}-count`}>
        {value.length} / {max}
      </span>
    </div>
  );
}

export const EMPTY_ANSWERS = {
  attended: '',
  notAttendedReason: '',
  experience: '',
  again: '',
  otherwise: '',
  connection: '',
  improve: '',
  consentFutureDinners: false,
  consentMedia: false,
};

export function toPayload(a) {
  const out = {
    attended: a.attended,
    consentFutureDinners: Boolean(a.consentFutureDinners),
    consentMedia: Boolean(a.consentMedia),
  };
  const improve = a.improve.trim();
  if (improve) out.improve = improve;
  if (a.attended === 'no') {
    const reason = a.notAttendedReason.trim();
    if (reason) out.notAttendedReason = reason;
  } else {
    for (const k of ['experience', 'again', 'otherwise', 'connection']) if (a[k]) out[k] = a[k];
  }
  return out;
}

export default function SurveyForm({ token, initial, supportEmail, editableUntilText, onSubmitted, onExpired }) {
  const uid = useId();
  const [a, setA] = useState(() => ({ ...EMPTY_ANSWERS, ...(initial || {}), notAttendedReason: initial?.notAttendedReason || '', improve: initial?.improve || '' }));
  const [state, setState] = useState({ pending: false, error: null });
  const set = (k) => (v) => setA((prev) => ({ ...prev, [k]: v }));
  const attendedNo = a.attended === 'no';

  const onSubmit = async (e) => {
    e.preventDefault();
    if (!a.attended) {
      setState({ pending: false, error: 'Answer the first question so we know which ones apply.' });
      return;
    }
    setState({ pending: true, error: null });
    const payload = toPayload(a);
    let res;
    let data = null;
    try {
      res = await fetch('/api/dinner/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, ...payload }),
      });
      try {
        data = await res.json();
      } catch {
        data = null;
      }
    } catch {
      setState({ pending: false, error: 'That did not go through. Check your connection and try again.' });
      return;
    }
    if (res.status === 410) {
      onExpired?.();
      return;
    }
    if (!res.ok || !data?.ok) {
      let msg = data?.error || 'That did not go through. Try again in a minute.';
      if (res.status === 409) msg = 'These answers can no longer be changed. Thanks for sending them.';
      if (res.status === 429) msg = 'Too many tries. Wait a minute and send again.';
      if (data?.fields) msg = `${msg} ${Object.values(data.fields).join(' ')}`;
      setState({ pending: false, error: msg });
      return;
    }
    setState({ pending: false, error: null });
    onSubmitted?.(payload);
  };

  return (
    <form className={s.form} onSubmit={onSubmit} noValidate>
      <SurveyChoice name="attended" num="1" legend="Did you attend?" options={SURVEY.attended} value={a.attended} onChange={set('attended')} optional={false} twoCol />

      {attendedNo && (
        <SurveyText id={`${uid}-reason`} label="What got in the way?" value={a.notAttendedReason} onChange={set('notAttendedReason')} max={COMMENT_MAX} rows={2} />
      )}

      {!attendedNo && (
        <>
          <SurveyChoice name="experience" num="2" legend="Did you have a good time?" options={SURVEY.experience} value={a.experience} onChange={set('experience')} />
          <SurveyChoice name="again" num="3" legend="Would you do it again at another show?" options={SURVEY.again} value={a.again} onChange={set('again')} />
          <SurveyChoice name="otherwise" num="4" legend="What would you have done otherwise?" options={SURVEY.otherwise} value={a.otherwise} onChange={set('otherwise')} />
          <SurveyChoice
            name="connection"
            num="5"
            legend="Did you meet someone you'd like to stay in touch with?"
            options={SURVEY.connection}
            value={a.connection}
            onChange={set('connection')}
            twoCol
          />
        </>
      )}

      <SurveyText id={`${uid}-improve`} label={`${attendedNo ? '2' : '6'}. Anything we could do better?`} value={a.improve} onChange={set('improve')} max={COMMENT_MAX} />

      <fieldset className={s.consents}>
        <legend className={s.legend}>
          Hear from us again? <span className={s.optional}>optional</span>
        </legend>
        <p className={s.consentText}>
          Neither box is required and your feedback counts the same either way. Check one only if you want it. Future dinners means an email when we run
          another one at a cannabis conference. The second is occasional email about new Dime media and intelligence products, kept on its own list. We record
          what you checked, when, and the wording you saw. To withdraw, uncheck it here
          {editableUntilText ? ` before ${editableUntilText}` : ''}, use the unsubscribe link in any email, or write to{' '}
          <a href={`mailto:${supportEmail}`}>{supportEmail}</a>.
        </p>
        <label className={s.consent}>
          <input type="checkbox" name="consentFutureDinners" checked={a.consentFutureDinners} onChange={(e) => set('consentFutureDinners')(e.target.checked)} />
          <span>{CONSENTS.futureDinners}</span>
        </label>
        <label className={s.consent}>
          <input type="checkbox" name="consentMedia" checked={a.consentMedia} onChange={(e) => set('consentMedia')(e.target.checked)} />
          <span>{CONSENTS.mediaProducts}</span>
        </label>
      </fieldset>

      <button type="submit" className={s.submit} disabled={state.pending}>
        {state.pending ? 'Sending...' : initial ? 'Update my answers' : 'Send feedback'}
      </button>
      <div className={s.status} role="status" aria-live="polite">
        {state.error && <span className={s.error}>{state.error}</span>}
      </div>
    </form>
  );
}
