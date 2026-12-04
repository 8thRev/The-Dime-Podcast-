// src/components/dinner/AdminEventForm.js
// Create or edit an event, schedule included, through the `event.save`
// action. Every schedule time is entered as wall time in the event's own
// timezone and converted to an ISO instant on submit (AdminTime.js).
//
// `compact` is the "new event" form on /dinner/admin: just enough to create a
// draft. The schedule, slots and choice lists are set on the event page.

import { useState } from 'react';
import { BUDGETS, CUISINES, AREAS } from '@/lib/dinner/options';
import { AdminActionForm } from './AdminAction';
import { fromZonedInput, toZonedInput } from './AdminTime';
import s from './Admin.module.css';

const ZONES = [
  'America/New_York', 'America/Chicago', 'America/Denver', 'America/Phoenix', 'America/Los_Angeles',
  'America/Anchorage', 'Pacific/Honolulu', 'America/Toronto', 'America/Vancouver', 'America/Edmonton',
  'America/Halifax', 'America/Detroit', 'America/Boise', 'Europe/London',
];

// The schedule fields that are instants, in the order the pilot runs them.
const SCHEDULE_TIMES = [
  ['registrationClosesAt', 'Registration closes', 'Matching runs automatically after this.'],
  ['releaseAt', 'Offers release', 'Only after you approve the draft groups.'],
  ['rsvpReminderAt', 'RSVP reminder', 'One reminder to guests who have not answered.'],
  ['rsvpDeadline', 'RSVP deadline', 'Unanswered offers expire and seats go to the waitlist.'],
  ['reservationDeadline', 'Reservation gate', 'You get the headcount and book by hand.'],
  ['feedbackAt', 'Feedback email', 'Next morning, one email per eligible guest.'],
];

export function validZone(tz) {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

function newSlotId() {
  return `slot-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

function Field({ label, name, hint, wide, children, ...input }) {
  const id = `ev-${name}`;
  return (
    <div className={`${s.field} ${wide ? s.fieldWide : ''}`}>
      <label className={s.label} htmlFor={id}>
        {label}
      </label>
      {children || <input id={id} name={name} {...input} aria-describedby={hint ? `${id}-hint` : undefined} />}
      {hint && (
        <span className={s.hint} id={`${id}-hint`}>
          {hint}
        </span>
      )}
    </div>
  );
}

function CheckGroup({ legend, name, options, selected }) {
  return (
    <fieldset className={`${s.fieldset} ${s.fieldWide}`}>
      <legend>{legend}</legend>
      <div className={s.checks}>
        {options.map((o) => (
          <label key={o.value} className={s.check}>
            <input type="checkbox" name={name} value={o.value} defaultChecked={selected.includes(o.value)} />
            {o.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export default function AdminEventForm({ event, compact = false, onResult }) {
  const ev = event || {};
  const sched = ev.schedule || {};
  const tz0 = ev.timezone || 'America/Denver';
  const [slots, setSlots] = useState(() =>
    (ev.slots || []).map((sl) => ({ id: sl.id, label: sl.label || '', local: toZonedInput(sl.startsAt, tz0) })),
  );

  const toArgs = (fd) => {
    const tz = String(fd.get('timezone') || '').trim();
    if (!validZone(tz)) return 'Timezone must be an IANA name such as America/Denver.';
    const str = (k) => String(fd.get(k) || '').trim();
    const args = {
      name: str('name'),
      slug: str('slug'),
      conference: str('conference'),
      city: str('city'),
      timezone: tz,
      dinnerDate: str('dinnerDate'),
    };
    if (!args.name || !args.slug) return 'Name and slug are required.';
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(args.slug)) return 'Slug: lowercase letters, numbers and single hyphens only.';
    if (compact) return { ...args, minTable: 4, maxTable: 8 };

    const schedule = {};
    for (const [key, label] of SCHEDULE_TIMES) {
      const raw = str(`sched-${key}`);
      if (!raw) {
        schedule[key] = null;
        continue;
      }
      const iso = fromZonedInput(raw, tz);
      if (!iso) return `${label}: not a valid date and time.`;
      schedule[key] = iso;
    }
    schedule.waitlistOfferHours = Number(str('waitlistOfferHours')) || 0;
    schedule.dayOfReminderMinutes = Number(str('dayOfReminderMinutes')) || 0;

    const outSlots = [];
    for (const sl of slots) {
      const startsAt = fromZonedInput(sl.local, tz);
      if (!sl.label.trim() || !startsAt) return 'Each dinner slot needs a label and a start time.';
      outSlots.push({ id: sl.id, label: sl.label.trim(), startsAt });
    }

    const minTable = Number(str('minTable'));
    const maxTable = Number(str('maxTable'));
    if (!(minTable >= 2 && maxTable >= minTable)) return 'Table size: minimum must be at least 2 and no more than the maximum.';

    return {
      ...args,
      supportEmail: str('supportEmail'),
      seatsNote: str('seatsNote') || null,
      arrival: str('arrival'),
      minTable,
      maxTable,
      budgets: fd.getAll('budgets').map(String),
      cuisines: fd.getAll('cuisines').map(String),
      areas: fd.getAll('areas').map(String),
      slots: outSlots,
      registrationClosesAt: schedule.registrationClosesAt,
      schedule,
    };
  };

  const setSlot = (i, patch) => setSlots((list) => list.map((sl, j) => (j === i ? { ...sl, ...patch } : sl)));

  return (
    <AdminActionForm action="event.save" toArgs={toArgs} submitLabel={compact ? 'Create draft event' : 'Save event'} onResult={onResult} doneText={compact ? 'Created.' : 'Saved.'}>
      <div className={s.fieldGrid}>
        <Field label="Event name" name="name" required defaultValue={ev.name || ''} placeholder="Table for Six: Denver" />
        <Field label="URL slug" name="slug" required defaultValue={ev.slug || ''} placeholder="denver-2027" hint="Public URL is /dinner/<slug>." pattern="[a-z0-9]+(-[a-z0-9]+)*" />
        <Field label="Conference" name="conference" defaultValue={ev.conference || ''} />
        <Field label="City" name="city" defaultValue={ev.city || ''} />
        <Field label="Event timezone (IANA)" name="timezone" required defaultValue={tz0} list="ev-zones" hint="Every time on this event is shown and entered in this zone." />
        <datalist id="ev-zones">
          {ZONES.map((z) => (
            <option key={z} value={z} />
          ))}
        </datalist>
        <Field label="Dinner date" name="dinnerDate" type="date" defaultValue={ev.dinnerDate || ''} />
      </div>

      {!compact && (
        <>
          <div className={s.fieldGrid}>
            <Field label="Smallest table" name="minTable" type="number" min={2} max={12} defaultValue={ev.minTable ?? 4} hint="Pilot rule: four confirmed is the floor." />
            <Field label="Largest table" name="maxTable" type="number" min={2} max={12} defaultValue={ev.maxTable ?? 8} hint="Never above the venue's confirmed capacity." />
            <Field label="Support email" name="supportEmail" type="email" defaultValue={ev.supportEmail || ''} />
            <Field label="Seats note (public)" name="seatsNote" defaultValue={ev.seatsNote || ''} placeholder="One or two tables of six to eight" />
            <Field label="Arrival instructions (sent with final plans)" name="arrival" wide>
              <textarea id="ev-arrival" name="arrival" rows={3} defaultValue={ev.arrival || ''} />
            </Field>
          </div>

          <fieldset className={s.fieldset}>
            <legend>Schedule, in {tz0} wall time</legend>
            <p className={s.hint}>Changing the timezone above keeps these wall times and moves the instants with it.</p>
            <div className={s.fieldGrid}>
              {SCHEDULE_TIMES.map(([key, label, hint]) => (
                <Field key={key} label={label} name={`sched-${key}`} type="datetime-local" defaultValue={toZonedInput(sched[key], tz0)} hint={hint} />
              ))}
              <Field label="Waitlist offer window (hours)" name="waitlistOfferHours" type="number" min={0} step="0.5" defaultValue={sched.waitlistOfferHours ?? ''} />
              <Field label="Day-of reminder (minutes before)" name="dayOfReminderMinutes" type="number" min={0} step={15} defaultValue={sched.dayOfReminderMinutes ?? 120} />
            </div>
          </fieldset>

          <fieldset className={s.fieldset}>
            <legend>Dinner start options</legend>
            {slots.length === 0 && <p className={s.hint}>No slots yet. Guests pick from these at signup.</p>}
            {slots.map((sl, i) => (
              <div className={s.slotRow} key={sl.id}>
                <div className={s.field}>
                  <label className={s.label} htmlFor={`slot-label-${i}`}>
                    Label
                  </label>
                  <input id={`slot-label-${i}`} value={sl.label} onChange={(e) => setSlot(i, { label: e.target.value })} placeholder="Early, 6:30 PM" />
                </div>
                <div className={s.field}>
                  <label className={s.label} htmlFor={`slot-at-${i}`}>
                    Starts ({tz0})
                  </label>
                  <input id={`slot-at-${i}`} type="datetime-local" value={sl.local} onChange={(e) => setSlot(i, { local: e.target.value })} />
                </div>
                <button type="button" className={`${s.btn} ${s.btnSmall}`} onClick={() => setSlots((list) => list.filter((_, j) => j !== i))} aria-label={`Remove slot ${sl.label || i + 1}`}>
                  Remove
                </button>
              </div>
            ))}
            <button type="button" className={`${s.btn} ${s.btnSmall}`} onClick={() => setSlots((list) => [...list, { id: newSlotId(), label: '', local: '' }])}>
              Add slot
            </button>
          </fieldset>

          <div className={s.fieldGrid}>
            <CheckGroup legend="Budgets offered" name="budgets" options={BUDGETS} selected={ev.budgets || []} />
            <CheckGroup legend="Cuisines offered" name="cuisines" options={CUISINES} selected={ev.cuisines || []} />
            <CheckGroup legend="Distance options offered" name="areas" options={AREAS} selected={ev.areas || []} />
          </div>
        </>
      )}
    </AdminActionForm>
  );
}
