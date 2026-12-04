// lib/dinner/emails.js
// Every dinner email, plain text first and a simple HTML twin built from the
// same blocks so the two cannot say different things. Times are always in the
// event's timezone with the zone name. No email names another guest.
//
// A block is a string (paragraph), { link, label } or { list: [...] }.

import { formatLocal } from './time.js';

const esc = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

function build(subject, blocks) {
  const text = blocks
    .filter(Boolean)
    .map((b) => {
      if (typeof b === 'string') return b;
      if (b.link) return `${b.label}:\n${b.link}`;
      if (b.list) return b.list.map((x) => `- ${x}`).join('\n');
      return '';
    })
    .join('\n\n');
  const html =
    '<!doctype html><html><body style="font-family:Georgia,serif;font-size:16px;line-height:1.55;color:#1a1a1a;max-width:560px;margin:0 auto;padding:24px 16px">' +
    blocks
      .filter(Boolean)
      .map((b) => {
        if (typeof b === 'string') return `<p style="margin:0 0 16px">${esc(b).replace(/\n/g, '<br>')}</p>`;
        if (b.link) {
          return `<p style="margin:0 0 16px"><a href="${esc(b.link)}" style="display:inline-block;background:#1a1a1a;color:#fff;padding:10px 18px;border-radius:4px;text-decoration:none">${esc(b.label)}</a></p>`;
        }
        if (b.list) return `<ul style="margin:0 0 16px;padding-left:20px">${b.list.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>`;
        return '';
      })
      .join('') +
    '</body></html>';
  return { subject, text, html };
}

const signoff = (c) => `The Dime\nQuestions or something feel off? Reply here or write to ${c.supportEmail}.`;
const when = (c, iso) => formatLocal(iso, c.event.timezone);
const venueLines = (c) => [
  `${c.venue.name}, ${c.venue.address}`,
  `${when(c, c.startsAt)}`,
  c.venue.menuUrl ? `Menu: ${c.venue.menuUrl}` : null,
  c.venue.mapUrl ? `Map: ${c.venue.mapUrl}` : null,
].filter(Boolean);

export const TEMPLATES = {
  verify: (c) =>
    build("You're on the list", [
      `Hi ${c.firstName},`,
      `You're on the list for Table for Six at ${c.event.conference} in ${c.event.city}. Confirm your email so we can include you when we match tables.`,
      { link: c.url, label: 'Confirm my email' },
      'What happens next:',
      {
        list: [
          `Registration closes ${when(c, c.event.schedule.registrationClosesAt)}.`,
          'We match tables at random from everyone whose time, budget and food preferences line up.',
          `If you're matched, you'll hear from us around ${when(c, c.event.schedule.releaseAt)} with an anonymous look at your table. No names.`,
          "Confirming your email is not an RSVP. Nothing is booked and you're not committed to anything yet.",
        ],
      },
      'Privacy: we use your name and email only to run this dinner. Tablemates never get your name, email, company or title from us. We delete identifiable data 90 days after the event.',
      `Didn't sign up? Ignore this email and nothing happens.`,
      signoff(c),
    ]),

  'manage.link': (c) =>
    build("You're already on the list", [
      `Hi ${c.firstName},`,
      `Someone (hopefully you) tried to sign this email up again for Table for Six at ${c.event.conference}. You're already on the list, so nothing changed.`,
      { link: c.url, label: 'Change my preferences or withdraw' },
      signoff(c),
    ]),

  'offer.send': (c) =>
    build("Look who's coming to dinner", [
      `Hi ${c.firstName},`,
      `We have a table for you. ${c.guestCount} people from the industry, you included, matched at random on time, budget and food.`,
      { list: venueLines(c) },
      `Estimated cost: $${c.venue.costLow} to $${c.venue.costHigh} per person, tax and tip included, drinks extra. Everyone pays their own way.`,
      `This is a proposal, not a reservation. Once enough people say yes, we book the table and send you the details. The group may still change a little.`,
      `See who's coming (anonymously) and RSVP by ${when(c, c.rsvpDeadline)}.`,
      { link: c.url, label: "See who's coming" },
      signoff(c),
    ]),

  'rsvp.reminder': (c) =>
    build('Still in for dinner?', [
      `Hi ${c.firstName},`,
      `You have a proposed seat at ${c.venue.name}, ${when(c, c.startsAt)}, and we haven't heard back yet.`,
      `We hold it until ${when(c, c.rsvpDeadline)}. After that it goes to someone on the waitlist. A no is fine too, it helps us plan.`,
      { link: c.url, label: 'Answer now' },
      signoff(c),
    ]),

  'waitlist.offer': (c) =>
    build('A seat opened up at dinner', [
      `Hi ${c.firstName},`,
      `A seat opened at a table that fits your preferences: ${c.guestCount} people, you included.`,
      { list: venueLines(c) },
      `Estimated cost: $${c.venue.costLow} to $${c.venue.costHigh} per person, tax and tip included, drinks extra.`,
      `The seat is yours if you answer by ${when(c, c.rsvpDeadline)}. After that it goes to the next person.`,
      { link: c.url, label: 'See the table and RSVP' },
      signoff(c),
    ]),

  'material.change': (c) =>
    build('A change to your dinner', [
      `Hi ${c.firstName},`,
      `Something important about your dinner changed: ${c.summary}`,
      { list: venueLines(c) },
      `Because it changed, we need a fresh yes from you by ${when(c, c.rsvpDeadline)}. If it no longer works, decline and you're off the hook.`,
      { link: c.url, label: 'Review and RSVP' },
      signoff(c),
    ]),

  'plans.confirm': (c) =>
    build("You've got dinner plans", [
      `Hi ${c.firstName},`,
      `The table is booked. ${c.guestCount} people, you included.`,
      { list: venueLines(c) },
      `Ask for the table under: ${c.alias}${c.tableNote ? ` (${c.tableNote})` : ''}`,
      c.arrival || null,
      'How it works: everyone pays their own way. There is no host and no pitch. Arrive when you can and stay as long as you like. Names are yours to share in person.',
      'Nothing else to confirm. If your plans change, cancel so we can tell the restaurant.',
      { link: c.url, label: 'View details or cancel' },
      signoff(c),
    ]),

  'dayof.reminder': (c) =>
    build(`Dinner tonight at ${c.startsLocalTime}`, [
      `Hi ${c.firstName},`,
      'Quick reminder about tonight.',
      { list: venueLines(c) },
      `Ask for the table under: ${c.alias}${c.tableNote ? ` (${c.tableNote})` : ''}`,
      c.arrival || null,
      "Can't make it after all? Cancel so we can tell the restaurant. No need to reply otherwise.",
      { link: c.url, label: 'View details or cancel' },
      signoff(c),
    ]),

  cancellation: (c) =>
    build('Your dinner is canceled', [
      `Hi ${c.firstName},`,
      c.reason ||
        `We had to cancel the dinner at ${c.venue ? c.venue.name : 'the restaurant'}. Sorry about that.`,
      'There is nothing you need to do, and nothing was charged. If we run another table at a future show, we hope to see you there.',
      signoff(c),
    ]),

  'unmatched.notice': (c) =>
    build("We couldn't seat you this time", [
      `Hi ${c.firstName},`,
      `We matched tables for ${c.event.conference} and couldn't place you. The honest reason: ${c.reason}`,
      "You're on the waitlist. If a seat opens at a table that fits your preferences, we'll email you. We won't put you somewhere that doesn't.",
      { link: c.url, label: 'Withdraw from the waitlist' },
      signoff(c),
    ]),

  // Copy is verbatim from #120.
  'feedback.send': (c) =>
    build('How was dinner?', [
      'Thanks for being part of our little experiment.',
      'The idea was simple. Put a few people from the industry around a table and see what happens.',
      "Curious how it went and whether it's something we should do at future shows.",
      { link: c.url, label: '30-second feedback' },
      'Appreciate you giving it a shot.',
      'Bryan / The Dime',
    ]),

  'admin.alert': (c) =>
    build(`[Table for Six] ${c.title}`, [
      c.message,
      { link: c.adminUrl, label: 'Open the dinner admin' },
      'Sent because this needs a person. Routine steps run on their own.',
    ]),
};

export function renderEmail(kind, ctx) {
  const t = TEMPLATES[kind];
  if (!t) throw new Error(`no template ${kind}`);
  return t(ctx);
}
