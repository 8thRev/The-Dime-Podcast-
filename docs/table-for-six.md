# Table for Six: build contract

Issues: #119 (dinner matching pilot) and #120 (feedback and pilot measurement).
This file is the interface between the three parts of the build. Pages import
only what is listed here; the backend implements exactly this. Change it here
first if a shape has to change.

## Ownership (files)

| Part | Owns |
|---|---|
| Backend | `app/lib/dinner/**` (except `options.js`), `app/src/pages/api/dinner/**`, `app/db/dinner/*.sql`, `app/test/dinner/**`, `vercel.json` cron entry, `.env.local.example` additions |
| Public pages | `app/src/pages/dinner/index.js`, `[eventSlug].js`, `joined.js`, `verify/`, `manage/`, `offer/`, `plans/`, `privacy.js`, `app/src/components/dinner/**` (except `Admin*`, `Survey*`), dinner CSS section in `globals.css`, `_app.js` analytics exclusion, `verify-site.mjs` samples |
| Feedback + admin | `app/src/pages/dinner/feedback/`, `app/src/pages/dinner/admin/**`, `app/src/components/dinner/Admin*.js`, `app/src/components/dinner/Survey*.js` |

`app/lib/dinner/options.js` is shared and already written: every choice list.

## Architecture decisions (owner to confirm before launch)

- **Store**: Postgres via `DATABASE_URL` (works with Supabase, Neon or Vercel
  Postgres) using the `postgres` npm driver, real transactions and unique
  constraints for capacity. `DINNER_STORE=memory` gives an in-process store
  for local dev and tests; it refuses to run when `VERCEL_ENV=production`.
  Nothing is ever written to the repo or local filesystem at runtime.
- **Scheduler**: Vercel Cron calls `GET /api/dinner/cron` every 15 minutes with
  `Authorization: Bearer $CRON_SECRET`. All timed work (reveal, reminders,
  expiry, feedback) is a row in `dinner_jobs` with a unique dedupe key, run
  with a lease, retried with backoff, and caught up after a missed tick.
  No in-memory timers.
- **Mail**: `lib/sendMail.js`. `DINNER_MAIL_MODE` = `off` (default; jobs are
  rendered and stored, nothing sent), `preview` (sent only to
  `DINNER_PREVIEW_TO`), `live`. Never `live` outside production.
- **Admin auth**: `DINNER_ADMIN_PASSWORD` (single operator for the pilot) →
  signed, httpOnly, SameSite=Strict session cookie (`DINNER_SESSION_SECRET`),
  8 hour expiry, CSRF token on every mutating admin request.
- **Feature gate**: `DINNER_ENABLED` unset means `/dinner/*` pages 404 and
  `/api/dinner/*` returns 404, except withdrawal/cancel links, which keep
  working for existing registrants (rollback rule from #119).
- **Tokens**: 32 random bytes, base64url, stored as SHA-256 hash, scoped to
  one purpose and one registration, with expiry. Purposes: `verify`,
  `manage`, `offer`, `plans`, `feedback`.

## Private page rules (every token page and every admin page)

- `getServerSideProps` sets `Cache-Control: private, no-store` and
  `Referrer-Policy: no-referrer`. `<meta name="robots" content="noindex,nofollow">`.
- No GA `page_view`, no Vercel Analytics event: `_app.js` skips both when
  `router.pathname` starts with a path in `PRIVATE_DINNER_PATHS`
  (exported from `lib/dinner/privatePaths.js`, written by the public pages part).
- GET renders. State changes only by POST from a button (link scanners).
- Never render another guest's name, email, company or title.

## Server-side functions (import from `@/lib/dinner/service`)

All are async. All return plain JSON-serialisable objects (dates as ISO strings).

```js
isDinnerEnabled(): boolean                     // sync

// Public
listPublicEvents(): PublicEvent[]              // status 'open' or 'closed', newest first
getPublicEvent(slug): PublicEvent | null       // null for draft or unknown

// Token pages. purpose is one of 'verify'|'manage'|'offer'|'plans'|'feedback'.
// Never throws for a bad token.
getTokenView(purpose, token): TokenView

// Admin (call requireAdmin first)
requireAdmin(req, res): { ok: true, csrf: string } | { ok: false }
listAdminEvents(): AdminEventRow[]
getAdminEvent(eventId): AdminEvent | null
getEventMetrics(eventId): EventMetrics | null
```

### Shapes

```js
PublicEvent = {
  slug, name, conference, city, timezone,          // timezone: IANA, e.g. 'America/Denver'
  status: 'open' | 'closed',
  dinnerDate: 'YYYY-MM-DD',
  registrationClosesAt: ISO,                        // render in event timezone
  slots: [{ id, label, startsAt: ISO }],            // dinner start options
  budgets: string[],                                // BUDGETS values offered for this event
  cuisines: string[], areas: string[],              // subsets of options.js values
  seatsNote: string | null,                         // e.g. 'One or two tables of six to eight'
  supportEmail: string,
}

TokenView =
  | { state: 'invalid' }                            // unknown token
  | { state: 'expired', eventName, supportEmail }
  | { state: 'ok', purpose, event: PublicEvent, ...purposeData }

// purposeData per purpose:
verify   → { alreadyVerified: boolean }
manage   → { registration: RegistrationPrefs, canEdit: boolean, withdrawn: boolean }
           // canEdit false once matched; withdraw still allowed until accepted
offer    → { offer: Offer }
plans    → { plans: Plans }
feedback → { feedback: { submitted: boolean, answers: SurveyAnswers | null, editableUntil: ISO } }

RegistrationPrefs = {
  firstName,                                         // shown back to the owner only
  segment, experience, region, starter,
  slotIds: string[], budget, cuisines: string[], areas: string[], dietary: string[],
  shareRegion: boolean, shareStarter: boolean, shareExperience: boolean,
}

Offer = {
  status: 'offered' | 'accepted' | 'declined' | 'expired' | 'withdrawn',
  rsvpDeadline: ISO,
  guestCount: number,                                // proposed seats incl. this guest
  guests: [{ label: 'Guest 1', segment, experience|null, region|null, starter|null, isYou: boolean }],
  venue: { name, address, menuUrl, cuisine, mapUrl },
  startsAt: ISO,
  estimatedCost: { low: number, high: number },      // per person, all in, excl. alcohol
  reservation: 'pending' | 'reserved',
  compositionMayChange: true,
  material: { changed: boolean, summary: string | null }, // fresh RSVP needed after a material change
}

Plans = {
  status: 'confirmed' | 'canceled' | 'event-canceled',
  venue: { name, address, menuUrl, mapUrl },
  startsAt: ISO, reservationAlias: string, tableNote: string | null,
  arrival: string,                                    // admin-written arrival instructions
  guestCount: number,
  canCancel: boolean,
}

SurveyAnswers = {
  attended: 'yes'|'no', notAttendedReason?: string,
  experience?, again?, otherwise?, connection?, improve?: string,   // SURVEY values
  consentFutureDinners: boolean, consentMedia: boolean,
}

AdminEventRow = { id, slug, name, city, dinnerDate, status, paused, counts: { interested, verified, offered, accepted, reserved } }

AdminEvent = {
  event: PublicEvent & { id, status: 'draft'|'open'|'closed'|'matching'|'offered'|'reserved'|'completed'|'canceled',
                          paused: boolean, schedule: { registrationClosesAt, releaseAt, rsvpReminderAt, rsvpDeadline,
                          waitlistOfferHours, reservationDeadline, dayOfReminderMinutes, feedbackAt },
                          minTable: number, maxTable: number, arrival: string },
  venues: Venue[],
  registrations: [{ id, ref: 'R-0007', status, segment, verified: boolean, createdAt, groupId|null, waitlisted: boolean }],
                          // no names or emails in the list; admin opens one to see contact (logged)
  draft: { seed, groups: [{ key, venueId, slotId, members: [registrationRef], reasons: string[] }], unmatched: [{ ref, reason }] } | null,
  groups: [{ id, venueId, slotId, status, alias, reservationRef, capacity, members: [{ ref, state, offerExpiresAt }],
             openTableNote: string, bookingUrl: string }],
  jobs: [{ id, kind, dedupeKey, status: 'pending'|'running'|'sent'|'failed'|'skipped', attempts, runAt, lastError|null }],
  alerts: [{ kind, message, at }],                     // only things needing action
  adminMinutes: number,
}

Venue = { id, name, address, menuUrl, bookingUrl, distance: 'walkable'|'short-ride'|'anywhere', cuisine,
          costLow, costHigh, dietaryNotes, dietarySupported: string[], capacity, slotIds: string[],
          cancellationTerms, separateChecks: boolean, noDeposit: boolean, active: boolean }

EventMetrics = {
  funnel: { signups, verified, offered, accepted, reserved, attended, canceled, noShow, unknown },
  feedback: { sent, responses, positive, definitelyAgain, metSomeone, futureDinnerOptIns, mediaOptIns },
  perTable: [{ groupId, alias, organizerSeated: boolean, confirmed, attended, responses, positive, definitelyAgain }],
  external: { confirmed, knownAttended, responses, positive, definitelyAgain }, // organizer excluded
  observations: [{ at, note }], adminMinutes,
  signal: { viableTable: boolean, attendanceRate: [num, den], majorityPositive: boolean, notes: string[] },
}
```

Rates are always shown as numerator / denominator. Unknown stays unknown.

## HTTP API (`/api/dinner/*`, JSON in and out)

Errors: `{ error: 'message', fields?: { name: 'message' } }` with 400, 404,
409 (state conflict, e.g. full or closed), 410 (expired token), 429, 503.

| Method, path | Body | 200 |
|---|---|---|
| POST `/api/dinner/signup` | `{ eventSlug, firstName, email, ageAttest: true, segment, experience?, region?, starter?, slotIds[], budget, cuisines[], areas[], dietary[], shareRegion, shareStarter, shareExperience, previewApproved: true, transactionalConsent: true, <honeypot + timing fields from lib/formSpam.js> }` | `{ ok: true }` (same response whether new or duplicate email: no enumeration) |
| POST `/api/dinner/verify` | `{ token }` | `{ ok: true, manageUrl }` |
| POST `/api/dinner/manage` | `{ token, action: 'update', ...RegistrationPrefs }` or `{ token, action: 'withdraw' }` | `{ ok: true, registration }` |
| POST `/api/dinner/rsvp` | `{ token, response: 'accept'|'decline' }` | `{ ok: true, offer }` (409 if full or past deadline) |
| POST `/api/dinner/cancel` | `{ token }` | `{ ok: true, plans }` |
| POST `/api/dinner/feedback` | `{ token, ...SurveyAnswers }` | `{ ok: true }` |
| GET `/api/dinner/cron` | header `Authorization: Bearer CRON_SECRET` | `{ ran: n }` |
| POST `/api/dinner/admin/login` | `{ password }` | sets cookie, `{ ok: true }` |
| POST `/api/dinner/admin/logout` | | clears cookie |
| POST `/api/dinner/admin/action` | `{ csrf, eventId?, action, ...args }` | `{ ok: true, ...result }` |

Admin actions: `event.save` (create/update, incl. schedule), `event.publish`,
`event.close`, `event.pause`, `event.resume`, `event.cancel`, `venue.save`,
`venue.archive`, `match.generate { seed? }`, `match.approve`, `group.reserve
{ groupId, reservationRef, confirmedCapacity, alias, tableNote }`,
`group.materialChange { groupId, summary }`, `group.cancel { groupId }`,
`registration.reveal { registrationId }` (returns name and email, audit
logged), `attendance.mark { registrationId, attended: 'yes'|'no'|'unknown' }`,
`job.retry { jobId }`, `job.skip { jobId }`, `feedback.schedule` (normally
automatic), `observation.add { note }`, `minutes.add { minutes }`,
`data.purge` (retention delete for the event).

Page URLs used in emails (all absolute from `SITE_URL`):
`/dinner/verify/<token>`, `/dinner/manage/<token>`, `/dinner/offer/<token>`,
`/dinner/plans/<token>`, `/dinner/feedback/<token>`.

## Backend notes

Gaps in the contract, filled with the simplest consistent answer. Shapes
above are unchanged; these only add.

- **Verify replay**: the first `POST /api/dinner/verify` returns a fresh
  `manageUrl`; a replay of the same link returns `{ ok: true, manageUrl: null }`
  so a leaked verify link cannot mint more manage links. Pages should handle
  `null` ("already confirmed, use the link in your email").
- **Plans link after a material change**: `getTokenView('plans', token)`
  returns `{ state: 'expired' }` once the seat has been re-offered, because the
  guest has a newer offer email to answer.
- **Extra fields**: `AdminEvent.event.maxGroups` (default 2, the 1 to 2 table
  pilot), `AdminEvent.registrations[].organizer` and `.attended`,
  `AdminEvent.alerts[].id` and `.title`, `AdminEvent.groups[].alias` falls back
  to a suggested alias, `AdminEvent.jobs[].note` and `.delivery`, and
  `draft.groups[].capacity`.
- **Extra admin actions**: `registration.organizer { registrationId, organizer }`
  (the only way to flag the organizer; the matcher never reads it, metrics
  do), `registration.delete { registrationId }` (deletion request: withdraws
  and purges one guest), `alert.dismiss { alertId }`, and `event.cancel { reason? }`
  / `group.cancel { groupId, reason? }` accept an optional reason for the email.
  `event.save` takes `{ event: {...} }` (or the fields at top level), creates
  when `eventId` is absent and returns `eventId`. Times may be ISO instants or
  `YYYY-MM-DDTHH:mm` wall times in the event timezone (DST safe).
- **Schedule is automatic**: registration close auto-drafts tables and alerts
  the admin; one `match.approve` releases offers at `releaseAt`. Everything else
  (reminder, expiry, waitlist, gate alert, confirmations, day-of, feedback,
  90 day purge) is planned from state on every cron tick. Confirmations go out
  on the next tick (at most 15 minutes), only the signup email is sent inline.
- **Distance**: a guest's `areas` is read as a maximum: ticking "short ride"
  also accepts walkable venues.
- **Preview suppression**: segment always shows. Experience is hidden unless
  another guest at the table shares the same shown (region, experience) pair;
  region is hidden unless another guest shares it.
- **Dietary needs** go into the OpenTable note as counts, no names. Signup copy
  should say they may be shared with the restaurant that way.
- **Mail**: `lib/sendMail.js` now passes an optional `html` through (backwards
  compatible). With `DINNER_MAIL_MODE=off` email jobs are marked `skipped` with
  a redacted copy stored; switching to live later does not resend them unless
  retried.
- **Admin when disabled**: admin actions 404 while `DINNER_ENABLED` is unset,
  so set it to configure a draft event; draft events are not public.
- **Dev**: `DINNER_STORE=memory DINNER_DEV_SEED=1` seeds `sample-expo` with a
  synthetic booked table and prints verify, manage, offer, plans and feedback
  links to the server console; minted links keep printing while the memory
  store is used. Pages must import `service.js` only from
  `getServerSideProps`, never from components (it pulls in `node:crypto`).
- **Tests**: `npm run test:dinner` uses the glob `test/dinner/*.test.mjs`,
  because Node 24's `--test` does not accept a bare directory.
