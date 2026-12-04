// lib/dinner/devSeed.js
// Local sample data so the dinner pages render without a database or mail.
// Loads only with DINNER_STORE=memory and DINNER_DEV_SEED=1 (store/index.js
// calls it once when the memory store is created). Every person here is
// fake: example.test addresses, invented first names.
//
// It prints one working link per token page to the server console, and the
// job runner keeps printing links it mints while the memory store is in use
// (devLogLink in core.js), so a signup's verify link shows up there too.

import { devLogLink, mintToken, newId } from './core.js';
import { addDays, localDate, localToUtc } from './time.js';

export { devLogLink as devLogTokenUrl };

const TZ = 'America/Denver';

const PEOPLE = [
  ['Avery', 'brands', 'mountain', '6-10', 'Ask me about hiking every fourteener in Colorado'],
  ['Jordan', 'retail', 'mountain', '2-5', 'Best taco spot in any city you have visited'],
  ['Sam', 'cultivation', 'west', '10-plus', 'Vintage motorcycles'],
  ['Riley', 'technology', 'west', '2-5', null],
  ['Casey', 'extraction', 'midwest', '6-10', 'Sourdough, too seriously'],
  ['Morgan', 'investor', 'northeast', '10-plus', null],
  ['Quinn', 'media', 'mountain', 'under-2', 'Podcasts nobody else listens to'],
  ['Drew', 'ancillary', 'south', '6-10', 'Minor league baseball'],
  ['Parker', 'newcomer', 'mountain', 'under-2', 'Switching careers after ten years in restaurants'],
  ['Reese', 'brands', 'west', '2-5', null],
  ['Skyler', 'retail', 'midwest', '6-10', 'Board games'],
  ['Rowan', 'cultivation', 'mountain', '10-plus', 'Fly fishing'],
  ['Emerson', 'technology', 'canada', '2-5', null],
  ['Hayden', 'other', 'south', '6-10', 'Live music in small rooms'],
];

export async function seedDevData(store) {
  if (process.env.DINNER_STORE !== 'memory' || process.env.DINNER_DEV_SEED !== '1') return;
  if (process.env.VERCEL_ENV === 'production') return;
  const now = new Date();
  const nowIso = now.toISOString();
  // Dates move with today so the sample event is always open.
  const day = localDate(addDays(nowIso, 10), TZ);
  const prev = localDate(addDays(nowIso, 9), TZ);
  const next = localDate(addDays(nowIso, 11), TZ);
  const at = (d, hm) => localToUtc(`${d}T${hm}`, TZ);

  const links = await store.tx(async (r) => {
    const event = await r.insert('events', {
      id: newId(),
      slug: 'sample-expo',
      name: 'Table for Six at Sample Expo',
      conference: 'Sample Expo',
      city: 'Denver',
      timezone: TZ,
      status: 'open',
      paused: false,
      dinnerDate: day,
      slots: [
        { id: 's1', label: '6:00 PM', startsAt: at(day, '18:00') },
        { id: 's2', label: '6:30 PM', startsAt: at(day, '18:30') },
        { id: 's3', label: '7:30 PM', startsAt: at(day, '19:30') },
      ],
      budgets: ['up-to-40', 'up-to-60', 'up-to-90'],
      cuisines: ['flexible', 'american', 'italian', 'mexican-latin', 'asian'],
      areas: ['walkable', 'short-ride', 'anywhere'],
      seatsNote: 'One or two tables of six to eight',
      schedule: {
        registrationClosesAt: at(prev, '18:00'),
        releaseAt: at(day, '09:00'),
        rsvpReminderAt: at(day, '11:30'),
        rsvpDeadline: at(day, '13:00'),
        waitlistOfferHours: 2,
        reservationDeadline: at(day, '14:00'),
        dayOfReminderMinutes: 120,
        feedbackAt: at(next, '09:00'),
      },
      minTable: 4,
      maxTable: 8,
      maxGroups: 2,
      arrival: 'Head past the bar to the back room and ask for the table under the name below. Arrive when you can.',
      adminMinutes: 0,
      createdAt: nowIso,
    });
    const venueA = await r.insert('venues', {
      id: newId(),
      eventId: event.id,
      name: 'Sample Kitchen',
      address: '1600 Example St, Denver, CO',
      menuUrl: 'https://example.com/menu',
      bookingUrl: 'https://www.opentable.com/',
      distance: 'walkable',
      cuisine: 'american',
      costLow: 35,
      costHigh: 55,
      dietaryNotes: 'Vegetarian and gluten free mains marked on the menu.',
      dietarySupported: ['vegetarian', 'gluten-free', 'dairy-free'],
      capacity: 8,
      slotIds: ['s1', 's2'],
      cancellationTerms: 'Free cancellation until 2pm the day of.',
      separateChecks: true,
      noDeposit: true,
      active: true,
    });
    await r.insert('venues', {
      id: newId(),
      eventId: event.id,
      name: 'Example Trattoria',
      address: '200 Placeholder Ave, Denver, CO',
      menuUrl: 'https://example.com/trattoria-menu',
      bookingUrl: 'https://www.opentable.com/',
      distance: 'short-ride',
      cuisine: 'italian',
      costLow: 45,
      costHigh: 80,
      dietaryNotes: 'Vegan pasta on request.',
      dietarySupported: ['vegetarian', 'vegan', 'gluten-free', 'nut-allergy'],
      capacity: 10,
      slotIds: ['s2', 's3'],
      cancellationTerms: 'Call by noon to change headcount.',
      separateChecks: true,
      noDeposit: true,
      active: true,
    });

    const regs = [];
    for (const [i, [firstName, segment, region, experience, starter]] of PEOPLE.entries()) {
      regs.push(
        await r.insert('registrations', {
          id: newId(),
          eventId: event.id,
          seq: i + 1,
          firstName,
          email: `guest${i + 1}@example.test`,
          emailNorm: `guest${i + 1}@example.test`,
          status: i >= 12 ? 'interested' : 'verified',
          verifiedAt: i >= 12 ? null : nowIso,
          segment,
          region,
          experience,
          starter,
          slotIds: i % 3 === 0 ? ['s1', 's2'] : ['s2', 's3'],
          budget: i % 4 === 0 ? 'up-to-90' : 'up-to-60',
          cuisines: i % 2 ? ['flexible'] : ['american', 'italian'],
          areas: ['short-ride'],
          dietary: i === 3 ? ['vegetarian'] : [],
          shareRegion: i % 3 !== 1,
          shareStarter: !!starter,
          shareExperience: i % 2 === 0,
          isOrganizer: i === 0,
          attended: 'unknown',
          consents: { ageAttest: true, previewApproved: true, transactionalDinnerEmails: true, at: nowIso, source: 'dev-seed' },
          createdAt: nowIso,
        })
      );
    }

    // A synthetic booked table so the offer, plans and feedback pages have
    // something to show. It would not exist yet on a real open event.
    const group = await r.insert('groups', {
      id: newId(),
      eventId: event.id,
      status: 'reserved',
      venueId: venueA.id,
      slotId: 's2',
      capacity: 8,
      seed: 'dev-seed',
      alias: 'The Dime table A',
      suggestedAlias: 'The Dime table A',
      reservationRef: 'DEV-0001',
      tableNote: 'Round table near the window',
      gateVersion: 1,
      createdAt: nowIso,
    });
    const memberships = [];
    for (const [i, reg] of regs.slice(0, 7).entries()) {
      const state = i === 6 ? 'offered' : 'confirmed';
      memberships.push(
        await r.insert('memberships', {
          id: newId(),
          eventId: event.id,
          groupId: group.id,
          registrationId: reg.id,
          state,
          active: true,
          version: 1,
          waitlist: i === 6,
          material: null,
          offerExpiresAt: at(day, '13:00'),
          sendAt: nowIso,
          acceptedAt: state === 'confirmed' ? nowIso : null,
          confirmedAt: state === 'confirmed' ? nowIso : null,
          createdAt: nowIso,
        })
      );
      await r.update('registrations', reg.id, { status: state });
    }

    const long = addDays(nowIso, 30);
    const mint = (purpose, reg, membershipId = null) => mintToken(r, { purpose, registrationId: reg.id, eventId: event.id, membershipId, expiresAt: long, now });
    return [
      ['verify', await mint('verify', regs[12])],
      ['manage', await mint('manage', regs[9])],
      ['offer (open)', await mint('offer', regs[6], memberships[6].id)],
      ['offer (accepted)', await mint('offer', regs[1], memberships[1].id)],
      ['plans', await mint('plans', regs[2], memberships[2].id)],
      ['feedback', await mint('feedback', regs[3], memberships[3].id)],
    ];
  });

  console.log('[dinner dev] seeded sample-expo with 14 fake registrations. Token pages:');
  for (const [label, token] of links) {
    devLogLink(label.split(' ')[0], token, label.padEnd(16));
  }
}
