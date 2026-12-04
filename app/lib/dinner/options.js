// lib/dinner/options.js
// Fixed choice lists for Table for Six (issues #119, #120). Shared by the
// signup form, the server validator, the matcher, the survey and the admin
// metrics, so a label cannot drift between the page that asks and the code
// that counts. Values are stored; labels are shown. Never rename a value
// once an event has registrations: stored rows would stop matching.

export const SEGMENTS = [
  { value: 'cultivation', label: 'Cultivation' },
  { value: 'extraction', label: 'Extraction and manufacturing' },
  { value: 'brands', label: 'Brands' },
  { value: 'retail', label: 'Retail' },
  { value: 'technology', label: 'Technology' },
  { value: 'ancillary', label: 'Ancillary services' },
  { value: 'media', label: 'Media' },
  { value: 'investor', label: 'Investor' },
  { value: 'newcomer', label: 'New to the industry' },
  { value: 'other', label: 'Other' },
];

export const EXPERIENCE_BANDS = [
  { value: 'under-2', label: 'Under 2 years in cannabis' },
  { value: '2-5', label: '2 to 5 years' },
  { value: '6-10', label: '6 to 10 years' },
  { value: '10-plus', label: 'More than 10 years' },
];

// Broad on purpose: a state plus a segment can already identify someone at
// a small show, so the preview may suppress region (see previewGuests()).
export const REGIONS = [
  { value: 'west', label: 'West' },
  { value: 'mountain', label: 'Mountain' },
  { value: 'midwest', label: 'Midwest' },
  { value: 'south', label: 'South' },
  { value: 'northeast', label: 'Northeast' },
  { value: 'canada', label: 'Canada' },
  { value: 'international', label: 'Outside North America' },
];

// Maximum comfortable per-person spend, tax and tip included, optional
// alcohol excluded. `max` is what the matcher compares against a venue's
// estimated all-in cost.
export const BUDGETS = [
  { value: 'up-to-40', label: 'Up to $40', max: 40 },
  { value: 'up-to-60', label: 'Up to $60', max: 60 },
  { value: 'up-to-90', label: 'Up to $90', max: 90 },
  { value: 'up-to-130', label: 'Up to $130', max: 130 },
];

export const CUISINES = [
  { value: 'flexible', label: 'Anything, I am flexible' },
  { value: 'american', label: 'American or steakhouse' },
  { value: 'italian', label: 'Italian' },
  { value: 'mexican-latin', label: 'Mexican or Latin' },
  { value: 'asian', label: 'Asian' },
  { value: 'mediterranean', label: 'Mediterranean' },
  { value: 'vegetarian-friendly', label: 'Vegetarian friendly' },
];

// Distance from the venue/expo, not neighbourhood names, so one list fits
// every city.
export const AREAS = [
  { value: 'walkable', label: 'Walkable from the expo' },
  { value: 'short-ride', label: 'A short ride is fine' },
  { value: 'anywhere', label: 'Anywhere in town' },
];

// Accommodation needs, not medical details. "Other" is answered by the venue
// note, never a free-text diagnosis.
export const DIETARY = [
  { value: 'vegetarian', label: 'Vegetarian' },
  { value: 'vegan', label: 'Vegan' },
  { value: 'gluten-free', label: 'Gluten free' },
  { value: 'dairy-free', label: 'Dairy free' },
  { value: 'nut-allergy', label: 'Nut allergy' },
  { value: 'shellfish-allergy', label: 'Shellfish allergy' },
  { value: 'halal', label: 'Halal' },
  { value: 'kosher', label: 'Kosher' },
];

// #120 survey. Order is the order shown.
export const SURVEY = {
  attended: [
    { value: 'yes', label: 'Yes' },
    { value: 'no', label: 'No' },
  ],
  experience: [
    { value: 'great', label: 'Had a great time' },
    { value: 'enjoyed', label: 'Enjoyed it' },
    { value: 'okay', label: 'It was okay' },
    { value: 'not-for-me', label: 'Not for me' },
  ],
  again: [
    { value: 'definitely', label: 'Definitely' },
    { value: 'maybe', label: 'Maybe' },
    { value: 'no', label: 'No' },
  ],
  otherwise: [
    { value: 'eaten-alone', label: 'Eaten alone' },
    { value: 'hotel', label: 'Gone back to the hotel' },
    { value: 'other-dinner', label: 'Made other dinner plans' },
    { value: 'other-event', label: 'Attended another event' },
    { value: 'other', label: 'Other' },
    { value: 'not-sure', label: 'Not sure' },
  ],
  connection: [
    { value: 'yes', label: 'Yes' },
    { value: 'no', label: 'No' },
  ],
};

// Versioned so a stored consent records exactly which wording was agreed to.
export const CONSENT_VERSION = '2026-12-v1';
export const CONSENTS = {
  futureDinners: 'Notify me about future dinners at cannabis conferences.',
  mediaProducts: 'Keep me informed about new cannabis media and industry intelligence products.',
};

export const STARTER_MAX = 140;
export const COMMENT_MAX = 600;

export const labelOf = (list, value) => list.find((o) => o.value === value)?.label || '';
