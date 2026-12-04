// Shared setup for the dinner tests: memory store, a movable clock, and a
// capturing mail transport in preview mode, so nothing can reach a real inbox.

process.env.DINNER_STORE = 'memory';
process.env.DINNER_ENABLED = '1';
process.env.DINNER_MAIL_MODE = 'preview';
process.env.DINNER_PREVIEW_TO = 'preview@example.test';
process.env.SITE_URL = 'https://dime.test';
process.env.DINNER_DEV_LOG_LINKS = '0';
delete process.env.DINNER_DEV_SEED;
delete process.env.VERCEL_ENV;

export const service = await import('../../lib/dinner/service.js');
export const { _resetStoreForTests, withTx } = await import('../../lib/dinner/store/index.js');
export const { _setClock } = await import('../../lib/dinner/clock.js');
export const { _setTransport } = await import('../../lib/dinner/mailer.js');
export const { runAdminAction } = await import('../../lib/dinner/admin.js');
export const { runScheduler } = await import('../../lib/dinner/jobs.js');

let current = Date.parse('2026-03-01T12:00:00Z');
export const outbox = [];
let failNext = 0;

export function setNow(iso) {
  current = Date.parse(iso);
}
export const now = () => new Date(current);

export function failSends(n) {
  failNext = n;
}

export function reset() {
  _resetStoreForTests();
  outbox.length = 0;
  failNext = 0;
  current = Date.parse('2026-03-01T12:00:00Z');
  _setClock(() => current);
  _setTransport(async (msg) => {
    if (failNext > 0) {
      failNext--;
      return { ok: false, configured: true, via: 'test' };
    }
    const ref = /^\[Preview ([^\]]+)\]/.exec(msg.subject)?.[1] || null;
    const url = /https:\/\/dime\.test\/dinner\/([a-z]+)\/([A-Za-z0-9_-]{43})/.exec(msg.text);
    outbox.push({ ...msg, ref, purpose: url?.[1] || null, token: url?.[2] || null });
    return { ok: true, configured: true, via: 'test' };
  });
}

export const mailsFor = (ref) => outbox.filter((m) => m.ref === ref);
export const lastMail = (ref, purpose) => mailsFor(ref).filter((m) => !purpose || m.purpose === purpose).at(-1);

export const admin = (action, args = {}) => runAdminAction(action, args, now());
export const cron = () => runScheduler(now());

// DST week in Denver: clocks spring forward on 2026-03-08 at 2am.
export const SCHEDULE = {
  registrationClosesAt: '2026-03-07T18:00',
  releaseAt: '2026-03-08T09:00',
  rsvpReminderAt: '2026-03-08T11:30',
  rsvpDeadline: '2026-03-08T13:00',
  waitlistOfferHours: 2,
  reservationDeadline: '2026-03-08T14:30',
  dayOfReminderMinutes: 120,
  feedbackAt: '2026-03-09T09:00',
};

export async function makeEvent(overrides = {}, venues = [{}]) {
  const { event } = await admin('event.save', {
    event: {
      slug: 'test-expo',
      name: 'Table for Six at Test Expo',
      conference: 'Test Expo',
      city: 'Denver',
      timezone: 'America/Denver',
      dinnerDate: '2026-03-08',
      slots: [
        { id: 's1', label: '6:30 PM', startsAt: '2026-03-08T18:30' },
        { id: 's2', label: '8:00 PM', startsAt: '2026-03-08T20:00' },
      ],
      schedule: SCHEDULE,
      ...overrides,
    },
  });
  const venueIds = [];
  for (const v of venues) {
    const out = await admin('venue.save', {
      eventId: event.id,
      venue: {
        name: 'Test Kitchen',
        address: '1 Test St, Denver',
        menuUrl: 'https://example.test/menu',
        bookingUrl: 'https://example.test/book',
        distance: 'walkable',
        cuisine: 'american',
        costLow: 30,
        costHigh: 55,
        dietarySupported: ['vegetarian', 'gluten-free'],
        capacity: 8,
        slotIds: ['s1'],
        separateChecks: true,
        noDeposit: true,
        ...v,
      },
    });
    venueIds.push(out.venue.id);
  }
  await admin('event.publish', { eventId: event.id });
  return { eventId: event.id, venueIds };
}

let n = 0;
export function guestBody(overrides = {}) {
  n++;
  return {
    eventSlug: 'test-expo',
    firstName: `Guest${n}`,
    email: `guest${n}@example.test`,
    ageAttest: true,
    segment: 'brands',
    experience: '2-5',
    region: 'mountain',
    starter: 'Ask me about trail running',
    slotIds: ['s1'],
    budget: 'up-to-60',
    cuisines: ['flexible'],
    areas: ['anywhere'],
    dietary: [],
    shareRegion: true,
    shareStarter: true,
    shareExperience: true,
    previewApproved: true,
    transactionalConsent: true,
    ...overrides,
  };
}

/** Sign up and verify. Returns { ref, manageUrl }. */
export async function verifiedGuest(overrides = {}) {
  const before = outbox.length;
  await service.signup(guestBody(overrides));
  const mail = outbox.slice(before).find((m) => m.purpose === 'verify');
  const out = await service.verify({ token: mail.token });
  return { ref: mail.ref, manageUrl: out.manageUrl, email: overrides.email };
}

/** Close, draft, approve and send offers. */
export async function matchAndRelease(eventId, seed = 'fixed-seed') {
  setNow('2026-03-08T01:30:00Z');
  await cron(); // closes registration and drafts automatically
  await admin('match.generate', { eventId, seed });
  await admin('match.approve', { eventId });
  setNow('2026-03-08T15:05:00Z'); // just after 9am MDT release
  await cron();
}

export async function adminView(eventId) {
  return service.getAdminEvent(eventId);
}
