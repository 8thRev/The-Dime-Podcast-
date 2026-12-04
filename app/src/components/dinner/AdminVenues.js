// src/components/dinner/AdminVenues.js
// Candidate restaurants (venue.save, venue.archive). The matcher treats every
// field here as a hard constraint, so the form asks for all of them. Actual
// availability is still confirmed by hand before anything is booked.

import { useState } from 'react';
import { AREAS, CUISINES, DIETARY, labelOf } from '@/lib/dinner/options';
import AdminAction, { AdminActionForm } from './AdminAction';
import { Badge } from './AdminBadges';
import s from './Admin.module.css';

function VenueForm({ venue, slots, onDone }) {
  const v = venue || {};
  const key = v.id || 'new';
  const fid = (n) => `venue-${key}-${n}`;

  const toArgs = (fd) => {
    const str = (k) => String(fd.get(k) || '').trim();
    const costLow = Number(str('costLow'));
    const costHigh = Number(str('costHigh'));
    const capacity = Number(str('capacity'));
    if (!str('name') || !str('address')) return 'Name and address are required.';
    if (!(costLow > 0 && costHigh >= costLow)) return 'Estimated cost: low must be above zero and no more than high.';
    if (!(capacity >= 1)) return 'Capacity must be at least 1.';
    for (const k of ['menuUrl', 'bookingUrl']) {
      const u = str(k);
      if (u && !/^https:\/\//.test(u)) return `${k === 'menuUrl' ? 'Menu' : 'Booking'} link must start with https://`;
    }
    return {
      ...(v.id ? { id: v.id } : {}),
      name: str('name'),
      address: str('address'),
      menuUrl: str('menuUrl'),
      bookingUrl: str('bookingUrl'),
      distance: str('distance'),
      cuisine: str('cuisine'),
      costLow,
      costHigh,
      capacity,
      dietaryNotes: str('dietaryNotes'),
      dietarySupported: fd.getAll('dietarySupported').map(String),
      slotIds: fd.getAll('slotIds').map(String),
      cancellationTerms: str('cancellationTerms'),
      separateChecks: fd.get('separateChecks') === 'on',
      noDeposit: fd.get('noDeposit') === 'on',
      active: fd.get('active') === 'on',
    };
  };

  const text = (name, label, { wide, ...props } = {}) => (
    <div className={`${s.field} ${wide ? s.fieldWide : ''}`}>
      <label className={s.label} htmlFor={fid(name)}>
        {label}
      </label>
      <input id={fid(name)} name={name} defaultValue={v[name] ?? ''} {...props} />
    </div>
  );

  return (
    <AdminActionForm action="venue.save" toArgs={toArgs} submitLabel={v.id ? 'Save venue' : 'Add venue'} resetOnSuccess={!v.id} onResult={onDone}>
      <div className={s.fieldGrid}>
        {text('name', 'Name', { required: true })}
        {text('address', 'Address', { required: true, wide: true })}
        {text('menuUrl', 'Menu link (verified)', { type: 'url', placeholder: 'https://' })}
        {text('bookingUrl', 'OpenTable or booking link', { type: 'url', placeholder: 'https://www.opentable.com/...' })}
        <div className={s.field}>
          <label className={s.label} htmlFor={fid('distance')}>
            Distance from expo
          </label>
          <select id={fid('distance')} name="distance" defaultValue={v.distance || 'walkable'}>
            {AREAS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </div>
        <div className={s.field}>
          <label className={s.label} htmlFor={fid('cuisine')}>
            Cuisine
          </label>
          <select id={fid('cuisine')} name="cuisine" defaultValue={v.cuisine || 'american'}>
            {CUISINES.filter((o) => o.value !== 'flexible').map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </div>
        {text('costLow', 'Est. cost low ($, all in)', { type: 'number', min: 1, step: 1, required: true })}
        {text('costHigh', 'Est. cost high ($, all in)', { type: 'number', min: 1, step: 1, required: true })}
        {text('capacity', 'Table capacity (seats)', { type: 'number', min: 1, max: 20, required: true })}
        {text('cancellationTerms', 'Cancellation terms', { wide: true })}
        <div className={`${s.field} ${s.fieldWide}`}>
          <label className={s.label} htmlFor={fid('dietaryNotes')}>
            Dietary accommodation notes
          </label>
          <textarea id={fid('dietaryNotes')} name="dietaryNotes" rows={2} defaultValue={v.dietaryNotes || ''} />
        </div>
        <fieldset className={`${s.fieldset} ${s.fieldWide}`}>
          <legend>Dietary needs this venue can verifiably handle</legend>
          <div className={s.checks}>
            {DIETARY.map((o) => (
              <label key={o.value} className={s.check}>
                <input type="checkbox" name="dietarySupported" value={o.value} defaultChecked={(v.dietarySupported || []).includes(o.value)} />
                {o.label}
              </label>
            ))}
          </div>
        </fieldset>
        <fieldset className={`${s.fieldset} ${s.fieldWide}`}>
          <legend>Dinner slots it can seat</legend>
          {slots.length === 0 ? (
            <p className={s.hint}>Add dinner slots in Event settings first.</p>
          ) : (
            <div className={s.checks}>
              {slots.map((sl) => (
                <label key={sl.id} className={s.check}>
                  <input type="checkbox" name="slotIds" value={sl.id} defaultChecked={(v.slotIds || []).includes(sl.id)} />
                  {sl.label}
                </label>
              ))}
            </div>
          )}
        </fieldset>
        <fieldset className={`${s.fieldset} ${s.fieldWide}`}>
          <legend>Terms</legend>
          <div className={s.checks}>
            <label className={s.check}>
              <input type="checkbox" name="noDeposit" defaultChecked={Boolean(v.noDeposit)} />
              No deposit, minimum spend or guarantee
            </label>
            <label className={s.check}>
              <input type="checkbox" name="separateChecks" defaultChecked={Boolean(v.separateChecks)} />
              Separate checks confirmed
            </label>
            <label className={s.check}>
              <input type="checkbox" name="active" defaultChecked={v.id ? Boolean(v.active) : true} />
              Active (the matcher may use it)
            </label>
          </div>
        </fieldset>
      </div>
    </AdminActionForm>
  );
}

function VenueCard({ venue, slots }) {
  const [editing, setEditing] = useState(false);
  const slotLabels = (venue.slotIds || []).map((id) => slots.find((sl) => sl.id === id)?.label || id);
  return (
    <div className={s.card}>
      <div className={s.cardHead}>
        <h3 className={s.h3}>{venue.name}</h3>
        <span className={s.btnRow}>
          {!venue.active && <Badge>archived</Badge>}
          {venue.noDeposit ? <Badge tone="ok">no deposit</Badge> : <Badge tone="danger">deposit or minimum</Badge>}
          {venue.separateChecks ? <Badge tone="ok">separate checks</Badge> : <Badge tone="warn">checks not confirmed</Badge>}
        </span>
      </div>
      {!editing && (
        <>
          <dl className={s.kv}>
            <dt>Address</dt>
            <dd>{venue.address}</dd>
            <dt>Cuisine, distance</dt>
            <dd>
              {labelOf(CUISINES, venue.cuisine) || venue.cuisine}, {labelOf(AREAS, venue.distance) || venue.distance}
            </dd>
            <dt>Est. all in</dt>
            <dd className={s.num}>
              ${venue.costLow} to ${venue.costHigh}
            </dd>
            <dt>Capacity</dt>
            <dd className={s.num}>{venue.capacity} seats</dd>
            <dt>Slots</dt>
            <dd>{slotLabels.length ? slotLabels.join(', ') : 'None'}</dd>
            <dt>Dietary</dt>
            <dd>
              {(venue.dietarySupported || []).map((d) => labelOf(DIETARY, d) || d).join(', ') || 'None verified'}
              {venue.dietaryNotes ? `. ${venue.dietaryNotes}` : ''}
            </dd>
            <dt>Cancellation</dt>
            <dd>{venue.cancellationTerms || 'Not recorded'}</dd>
            <dt>Links</dt>
            <dd>
              {venue.menuUrl ? (
                <a href={venue.menuUrl} target="_blank" rel="noopener noreferrer">
                  Menu
                </a>
              ) : (
                'No menu link'
              )}
              {' · '}
              {venue.bookingUrl ? (
                <a href={venue.bookingUrl} target="_blank" rel="noopener noreferrer">
                  Booking
                </a>
              ) : (
                'No booking link'
              )}
            </dd>
          </dl>
          <div className={s.btnRow} style={{ marginTop: 14 }}>
            <button type="button" className={`${s.btn} ${s.btnSmall}`} onClick={() => setEditing(true)}>
              Edit
            </button>
            {venue.active && (
              <AdminAction action="venue.archive" args={{ venueId: venue.id }} label="Archive" small confirm="Archive this venue? The matcher stops using it; existing groups keep it." doneText="Archived." />
            )}
          </div>
        </>
      )}
      {editing && (
        <>
          <VenueForm venue={venue} slots={slots} onDone={() => setEditing(false)} />
          <button type="button" className={`${s.btn} ${s.btnSmall}`} style={{ marginTop: 10 }} onClick={() => setEditing(false)}>
            Close without saving
          </button>
        </>
      )}
    </div>
  );
}

export default function AdminVenues({ venues, slots }) {
  return (
    <div>
      <p className={s.p}>
        Prefer quiet, conversation-friendly rooms near the expo with no deposit and separate checks. Requests made to the restaurant are preferences, not
        guarantees.
      </p>
      {venues.length === 0 && <p className={s.p}>No venues yet. The matcher needs at least one active venue.</p>}
      <div className={s.cols}>
        {venues.map((v) => (
          <VenueCard key={v.id} venue={v} slots={slots} />
        ))}
      </div>
      <details className={s.card}>
        <summary className={s.h3} style={{ cursor: 'pointer', marginBottom: 0 }}>
          Add a venue
        </summary>
        <div style={{ marginTop: 16 }}>
          <VenueForm slots={slots} />
        </div>
      </details>
    </div>
  );
}
