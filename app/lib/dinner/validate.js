// lib/dinner/validate.js
// Server-side validation for every guest input. Choice fields must be a value
// from options.js and, where the event offers a subset, from that subset.
// Errors come back per field so the form can point at the right input.

import { SEGMENTS, EXPERIENCE_BANDS, REGIONS, BUDGETS, CUISINES, AREAS, DIETARY, SURVEY, STARTER_MAX, COMMENT_MAX } from './options.js';
import { badRequest } from './errors.js';

const values = (list) => list.map((o) => o.value);
const EMAIL_RE = /^[^\s@<>()[\]\,;:"]+@[^\s@<>()[\]\,;:"]+\.[^\s@<>()[\]\,;:"]{2,}$/;

// The starter is shown to tablemates, so anything that is a way to find or
// contact a person is refused rather than silently stripped.
const CONTACT_RE = [
  /[^\s@]+@[^\s@]+\.[a-z]{2,}/i,
  /(https?:\/\/|www\.)\S+/i,
  /\b[a-z0-9-]+\.(com|net|org|io|co|ca|us|biz|info|ai)\b/i,
  /(^|\s)@[a-z0-9_]{2,}/i,
  /(\+?\d[\s().-]?){7,}/,
];

export const normalizeEmail = (email) => String(email || '').trim().toLowerCase();

const str = (v) => (typeof v === 'string' ? v.trim() : '');
const arr = (v) => (Array.isArray(v) ? [...new Set(v.filter((x) => typeof x === 'string'))] : []);

/** Preferences shared by signup and the manage page. */
export function validatePrefs(body, event, errors = {}) {
  const firstName = str(body.firstName);
  if (!firstName) errors.firstName = 'Add your first name.';
  else if (firstName.length > 60) errors.firstName = 'Keep it under 60 characters.';

  const segment = str(body.segment);
  if (!values(SEGMENTS).includes(segment)) errors.segment = 'Pick the part of the industry you work in.';

  const experience = str(body.experience) || null;
  if (experience && !values(EXPERIENCE_BANDS).includes(experience)) errors.experience = 'Pick one of the options.';

  const region = str(body.region) || null;
  if (region && !values(REGIONS).includes(region)) errors.region = 'Pick one of the options.';

  const starter = str(body.starter).replace(/\s+/g, ' ') || null;
  if (starter && starter.length > STARTER_MAX) errors.starter = `Keep it under ${STARTER_MAX} characters.`;
  else if (starter && CONTACT_RE.some((re) => re.test(starter))) {
    errors.starter = 'Leave out emails, links, handles and phone numbers. Tablemates only see this line.';
  }

  const slotIds = arr(body.slotIds);
  const eventSlots = (event.slots || []).map((s) => s.id);
  if (!slotIds.length || slotIds.some((s) => !eventSlots.includes(s))) errors.slotIds = 'Pick at least one time that works.';

  const budget = str(body.budget);
  const offeredBudgets = event.budgets?.length ? event.budgets : values(BUDGETS);
  if (!offeredBudgets.includes(budget) || !values(BUDGETS).includes(budget)) errors.budget = 'Pick a budget.';

  const cuisines = arr(body.cuisines);
  const offeredCuisines = event.cuisines?.length ? event.cuisines : values(CUISINES);
  if (!cuisines.length || cuisines.some((c) => !offeredCuisines.includes(c) || !values(CUISINES).includes(c))) {
    errors.cuisines = 'Pick at least one kind of food.';
  }

  const areas = arr(body.areas);
  const offeredAreas = event.areas?.length ? event.areas : values(AREAS);
  if (!areas.length || areas.some((a) => !offeredAreas.includes(a) || !values(AREAS).includes(a))) {
    errors.areas = 'Pick at least one distance.';
  }

  const dietary = arr(body.dietary);
  if (dietary.some((d) => !values(DIETARY).includes(d))) errors.dietary = 'Pick from the listed options.';

  return {
    firstName,
    segment,
    experience,
    region,
    starter,
    slotIds,
    budget,
    cuisines,
    areas,
    dietary,
    shareRegion: body.shareRegion === true,
    shareStarter: body.shareStarter === true,
    shareExperience: body.shareExperience === true,
  };
}

export function validateSignup(body, event) {
  const errors = {};
  const prefs = validatePrefs(body, event, errors);
  const email = normalizeEmail(body.email);
  if (!email || email.length > 254 || !EMAIL_RE.test(email)) errors.email = 'Enter a valid email address.';
  if (body.ageAttest !== true) errors.ageAttest = 'Table for Six is for adults 21 and over.';
  if (body.previewApproved !== true) errors.previewApproved = 'Approve what your tablemates will see.';
  if (body.transactionalConsent !== true) errors.transactionalConsent = 'We need to email you about this dinner.';
  if (Object.keys(errors).length) throw badRequest('Some fields need fixing.', errors);
  return { ...prefs, email: String(body.email).trim(), emailNorm: email };
}

export function validateSurvey(body) {
  const errors = {};
  const pick = (name, list, required) => {
    const v = str(body[name]);
    if (!v) {
      if (required) errors[name] = 'Pick one.';
      return undefined;
    }
    if (!values(list).includes(v)) errors[name] = 'Pick one of the options.';
    return v;
  };
  const attended = pick('attended', SURVEY.attended, true);
  const out = { attended };
  if (attended === 'no') {
    const reason = str(body.notAttendedReason);
    if (reason.length > COMMENT_MAX) errors.notAttendedReason = `Keep it under ${COMMENT_MAX} characters.`;
    if (reason) out.notAttendedReason = reason;
  } else if (attended === 'yes') {
    for (const k of ['experience', 'again', 'otherwise', 'connection']) {
      const v = pick(k, SURVEY[k], false);
      if (v) out[k] = v;
    }
  }
  const improve = str(body.improve);
  if (improve.length > COMMENT_MAX) errors.improve = `Keep it under ${COMMENT_MAX} characters.`;
  if (improve) out.improve = improve;
  // Unchecked unless the guest ticked it: anything but literal true is no.
  out.consentFutureDinners = body.consentFutureDinners === true;
  out.consentMedia = body.consentMedia === true;
  if (Object.keys(errors).length) throw badRequest('Some answers need fixing.', errors);
  return out;
}
