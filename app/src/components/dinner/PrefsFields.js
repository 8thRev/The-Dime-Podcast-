// src/components/dinner/PrefsFields.js
// The preference fields shared by "Save me a seat" (signup) and the manage
// page, plus the live preview card the guest has to approve. One component so
// the two pages ask the same questions with the same labels, and so the
// preview is always the real GuestCard.
//
// Every choice list comes from lib/dinner/options.js. The event narrows
// budgets, cuisines and areas to what it actually offers.
//
// Ids are `dn-<field>` for a single input and `dn-<field>-<i>` for each
// option in a group, with the error at `dn-<field>-error`. focusFirstError()
// relies on that.

import { useEffect, useRef } from 'react';
import {
  SEGMENTS,
  EXPERIENCE_BANDS,
  REGIONS,
  BUDGETS,
  CUISINES,
  AREAS,
  DIETARY,
  STARTER_MAX,
} from '@/lib/dinner/options';
import GuestCard from './GuestCard';
import { formatDateTime } from './format';

export const STARTER_PROMPT = 'Outside cannabis, what could you talk about for hours?';

export const EMPTY_PREFS = {
  segment: '',
  experience: '',
  region: '',
  starter: '',
  slotIds: [],
  budget: '',
  cuisines: [],
  areas: [],
  dietary: [],
  shareRegion: true,
  shareStarter: true,
  shareExperience: true,
  previewApproved: false,
};

// Order the fields appear in, so the first error in page order gets focus.
export const PREF_FIELD_ORDER = ['segment', 'experience', 'region', 'starter', 'slotIds', 'budget', 'areas', 'cuisines', 'dietary', 'previewApproved'];

export function focusFirstError(order, errors) {
  const first = order.find((name) => errors[name]);
  if (!first || typeof document === 'undefined') return;
  const el = document.getElementById(`dn-${first}`) || document.getElementById(`dn-${first}-0`);
  if (el) el.focus();
}

/** What tablemates will see, given the current answers and share toggles. */
export function previewOf(prefs) {
  return {
    segment: prefs.segment,
    experience: prefs.shareExperience ? prefs.experience || null : null,
    region: prefs.shareRegion ? prefs.region || null : null,
    starter: prefs.shareStarter ? (prefs.starter || '').trim() || null : null,
  };
}

/** Client checks that mirror the contract. The server is still the authority. */
export function validatePrefs(prefs, event) {
  const errors = {};
  if (!SEGMENTS.some((s) => s.value === prefs.segment)) errors.segment = 'Pick the part of the industry closest to what you do.';
  if ((prefs.starter || '').length > STARTER_MAX) errors.starter = `Keep it to ${STARTER_MAX} characters.`;
  if (!prefs.slotIds.length) errors.slotIds = 'Pick at least one time that works.';
  if (!event.budgets.includes(prefs.budget)) errors.budget = 'Pick a budget so we only suggest places you are comfortable with.';
  if (!prefs.previewApproved) errors.previewApproved = 'Check the card above, then tick this box to confirm it.';
  return errors;
}

const optionsFor = (list, allowed) => (Array.isArray(allowed) ? list.filter((o) => allowed.includes(o.value)) : list);

function FieldError({ name, error }) {
  if (!error) return null;
  return (
    <p id={`dn-${name}-error`} className="dn-error">
      {error}
    </p>
  );
}

export function ChoiceGroup({ name, legend, hint, type, options, value, onChange, error, optional = false, columns = false }) {
  const hintId = hint ? `dn-${name}-hint` : undefined;
  const describedBy = [hintId, error ? `dn-${name}-error` : null].filter(Boolean).join(' ') || undefined;
  const isChecked = (v) => (type === 'checkbox' ? value.includes(v) : value === v);
  const toggle = (v) => {
    if (type === 'radio') onChange(name, v);
    else onChange(name, value.includes(v) ? value.filter((x) => x !== v) : [...value, v]);
  };
  return (
    <fieldset className="dn-fieldset" aria-describedby={describedBy} aria-invalid={error ? 'true' : undefined}>
      <legend className="dn-legend">
        {legend}
        {optional && <span className="dn-optional"> (optional)</span>}
      </legend>
      {hint && (
        <p id={hintId} className="dn-hint">
          {hint}
        </p>
      )}
      <div className={`dn-choices${columns ? ' dn-choices--cols' : ''}`}>
        {options.map((o, i) => (
          <label key={o.value || 'none'} className="dn-choice" htmlFor={`dn-${name}-${i}`}>
            <input
              id={`dn-${name}-${i}`}
              type={type}
              name={name}
              value={o.value}
              checked={isChecked(o.value)}
              onChange={() => toggle(o.value)}
            />
            <span>
              {o.label}
              {o.sub && <span className="dn-choice-sub">{o.sub}</span>}
            </span>
          </label>
        ))}
      </div>
      <FieldError name={name} error={error} />
    </fieldset>
  );
}

export function CheckRow({ name, checked, onChange, error, children, hint }) {
  const describedBy = [hint ? `dn-${name}-hint` : null, error ? `dn-${name}-error` : null].filter(Boolean).join(' ') || undefined;
  return (
    <div className="dn-checkrow">
      <label className="dn-choice dn-choice--solo" htmlFor={`dn-${name}`}>
        <input
          id={`dn-${name}`}
          type="checkbox"
          name={name}
          checked={checked}
          onChange={(e) => onChange(name, e.target.checked)}
          aria-invalid={error ? 'true' : undefined}
          aria-describedby={describedBy}
        />
        <span>{children}</span>
      </label>
      {hint && (
        <p id={`dn-${name}-hint`} className="dn-hint">
          {hint}
        </p>
      )}
      <FieldError name={name} error={error} />
    </div>
  );
}

export default function PrefsFields({ event, value, onChange, errors = {} }) {
  const preview = previewOf(value);
  const signature = JSON.stringify(preview);
  const lastSignature = useRef(signature);
  const changedAfterApproval = useRef(false);

  // Approval is of one exact card. If the card changes after the box was
  // ticked, the tick no longer describes what is on screen, so it is cleared.
  useEffect(() => {
    if (lastSignature.current === signature) return;
    lastSignature.current = signature;
    if (value.previewApproved) {
      changedAfterApproval.current = true;
      onChange('previewApproved', false);
    }
  }, [signature, value.previewApproved, onChange]);

  const starterLeft = STARTER_MAX - (value.starter || '').length;
  const tz = event.timezone;
  const slotOptions = event.slots.map((s) => ({ value: s.id, label: s.label, sub: formatDateTime(s.startsAt, tz) }));
  const budgetOptions = optionsFor(BUDGETS, event.budgets).map((b) => ({ ...b, sub: 'Per person, tax and tip in, drinks extra' }));
  const none = { value: '', label: 'Rather not say' };

  return (
    <>
      <div className="dn-step">
        <h2 className="section-label">What you do</h2>
        <ChoiceGroup
          name="segment"
          legend="Which part of the industry are you in?"
          hint="Shown on your card. Pick the closest one, it does not have to be perfect."
          type="radio"
          options={SEGMENTS}
          value={value.segment}
          onChange={onChange}
          error={errors.segment}
          columns
        />
        <ChoiceGroup
          name="experience"
          legend="How long have you been in cannabis?"
          type="radio"
          options={[...EXPERIENCE_BANDS, none]}
          value={value.experience}
          onChange={onChange}
          error={errors.experience}
          optional
          columns
        />
        <ChoiceGroup
          name="region"
          legend="Where are you based, roughly?"
          hint="Broad on purpose. At a small show, a state plus a segment can be enough to tell who someone is."
          type="radio"
          options={[...REGIONS, none]}
          value={value.region}
          onChange={onChange}
          error={errors.region}
          optional
          columns
        />
      </div>

      <div className="dn-step">
        <h2 className="section-label">Conversation starter</h2>
        <div className="dn-field">
          <label className="dn-legend" htmlFor="dn-starter">
            {STARTER_PROMPT}
            <span className="dn-optional"> (optional)</span>
          </label>
          <p id="dn-starter-hint" className="dn-hint">
            Fly fishing, the Bills, sourdough, whatever. Please leave out names, companies and brands, yours or
            anyone else&apos;s. This shows up on your card as written.
          </p>
          <textarea
            id="dn-starter"
            name="starter"
            className="dn-input"
            rows={2}
            maxLength={STARTER_MAX}
            value={value.starter}
            onChange={(e) => onChange('starter', e.target.value)}
            aria-describedby={`dn-starter-hint dn-starter-count${errors.starter ? ' dn-starter-error' : ''}`}
            aria-invalid={errors.starter ? 'true' : undefined}
          />
          <p id="dn-starter-count" className="meta" aria-live="polite">
            {starterLeft} characters left
          </p>
          <FieldError name="starter" error={errors.starter} />
        </div>
      </div>

      <div className="dn-step">
        <h2 className="section-label">When and where</h2>
        <ChoiceGroup
          name="slotIds"
          legend="Which start times work for you?"
          hint={`Pick every one you could make. Times are local to ${event.city}.`}
          type="checkbox"
          options={slotOptions}
          value={value.slotIds}
          onChange={onChange}
          error={errors.slotIds}
        />
        <ChoiceGroup
          name="budget"
          legend="What's comfortable to spend?"
          hint="Everyone pays for their own meal. We only suggest places that fit."
          type="radio"
          options={budgetOptions}
          value={value.budget}
          onChange={onChange}
          error={errors.budget}
        />
        <ChoiceGroup
          name="areas"
          legend="How far are you happy to go?"
          type="checkbox"
          options={optionsFor(AREAS, event.areas)}
          value={value.areas}
          onChange={onChange}
          error={errors.areas}
        />
        <ChoiceGroup
          name="cuisines"
          legend="What sounds good?"
          hint="Pick any that work."
          type="checkbox"
          options={optionsFor(CUISINES, event.cuisines)}
          value={value.cuisines}
          onChange={onChange}
          error={errors.cuisines}
          columns
        />
        <ChoiceGroup
          name="dietary"
          legend="Anything the restaurant needs to accommodate?"
          hint="Only the accommodation, please, no medical details. We pass it to the restaurant without your name, and never show it to tablemates."
          type="checkbox"
          options={DIETARY}
          value={value.dietary}
          onChange={onChange}
          error={errors.dietary}
          optional
          columns
        />
      </div>

      <div className="dn-step">
        <h2 className="section-label">Your card</h2>
        <p className="dn-body">
          This is everything your tablemates will see before dinner. No name, no company, no title. You meet the
          person at the table.
        </p>
        <div className="dn-preview">
          <div className="dn-preview-card">
            <GuestCard label="Guest" isYou preview {...preview} />
          </div>
          <fieldset className="dn-fieldset dn-preview-toggles">
            <legend className="dn-legend">Show on my card</legend>
            <CheckRow name="shareExperience" checked={value.shareExperience} onChange={onChange}>
              How long I have been in cannabis
              {!value.experience && <span className="dn-choice-sub">You have not picked one</span>}
            </CheckRow>
            <CheckRow name="shareRegion" checked={value.shareRegion} onChange={onChange}>
              Where I am based
              {!value.region && <span className="dn-choice-sub">You have not picked one</span>}
            </CheckRow>
            <CheckRow name="shareStarter" checked={value.shareStarter} onChange={onChange}>
              My conversation starter
              {!(value.starter || '').trim() && <span className="dn-choice-sub">You have not written one</span>}
            </CheckRow>
          </fieldset>
        </div>
        <CheckRow
          name="previewApproved"
          checked={value.previewApproved}
          onChange={(name, checked) => {
            changedAfterApproval.current = false;
            onChange(name, checked);
          }}
          error={errors.previewApproved}
          hint={changedAfterApproval.current && !value.previewApproved ? 'Your card changed, so take another look before you confirm.' : undefined}
        >
          I have checked my card. Tablemates can see exactly this.
        </CheckRow>
      </div>
    </>
  );
}
