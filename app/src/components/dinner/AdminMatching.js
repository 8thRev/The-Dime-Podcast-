// src/components/dinner/AdminMatching.js
// Seeded draft groups (match.generate) and the one-time release approval
// (match.approve). The draft shows why each group fits and why each unmatched
// guest did not: the matcher never relaxes a constraint silently, so the
// reasons are what the operator reviews.

import { useState } from 'react';
import AdminAction, { AdminActionForm } from './AdminAction';
import { Badge } from './AdminBadges';
import { Time } from './AdminTime';
import s from './Admin.module.css';

export default function AdminMatching({ draft, groups, venues, slots, event }) {
  const [seed, setSeed] = useState(draft?.seed ?? '');
  const approved = groups.length > 0;
  const venueName = (id) => venues.find((v) => v.id === id)?.name || 'Unknown venue';
  const slot = (id) => slots.find((sl) => sl.id === id);
  const tooSmall = (draft?.groups || []).filter((g) => g.members.length < event.minTable);

  return (
    <div className={s.stack}>
      {approved ? (
        <div className={s.callout}>
          Groups were approved and released. Rerunning the matcher is not offered here, so existing offers and confirmations cannot be disturbed. Handle
          changes per group below.
        </div>
      ) : (
        <div className={s.card}>
          <h3 className={s.h3}>Generate a draft</h3>
          <p className={s.p}>
            Same seed, same input, same groups. Leave the seed blank for a fresh random one; note the seed if you want to reproduce a draft later.
          </p>
          <AdminActionForm
            action="match.generate"
            submitLabel={draft ? 'Regenerate draft' : 'Generate draft'}
            doneText="Draft ready below."
            toArgs={() => (seed.trim() ? { seed: seed.trim() } : {})}
          >
            <div className={s.fieldGrid}>
              <div className={s.field}>
                <label className={s.label} htmlFor="match-seed">
                  Seed (optional)
                </label>
                <input id="match-seed" value={seed} onChange={(e) => setSeed(e.target.value)} autoComplete="off" />
              </div>
            </div>
          </AdminActionForm>
        </div>
      )}

      {draft && !approved && (
        <>
          <div className={s.sectionHead}>
            <h3 className={s.h3}>
              Draft: {draft.groups.length} {draft.groups.length === 1 ? 'group' : 'groups'}, {draft.unmatched.length} unmatched
            </h3>
            <span className="meta">
              Seed <span className={s.mono}>{String(draft.seed)}</span>
            </span>
          </div>
          {tooSmall.length > 0 && (
            <div className={s.warnBox}>
              {tooSmall.length} {tooSmall.length === 1 ? 'group is' : 'groups are'} below the {event.minTable} guest minimum. Approving still releases offers,
              but such a table proceeds only if at least {event.minTable} accept.
            </div>
          )}
          <div className={s.cols}>
            {draft.groups.map((g, i) => {
              const sl = slot(g.slotId);
              return (
                <div className={s.card} key={g.key}>
                  <div className={s.cardHead}>
                    <h4 className={s.h3}>Group {i + 1}</h4>
                    <Badge tone={g.members.length >= event.minTable ? 'ok' : 'warn'}>{g.members.length} guests</Badge>
                  </div>
                  <dl className={s.kv}>
                    <dt>Venue</dt>
                    <dd>{venueName(g.venueId)}</dd>
                    <dt>Time</dt>
                    <dd>{sl ? <>{sl.label}, <Time iso={sl.startsAt} tz={event.timezone} /></> : 'Unknown slot'}</dd>
                    <dt>Members</dt>
                    <dd className={s.mono}>{g.members.join(', ')}</dd>
                    <dt>Why it fits</dt>
                    <dd>
                      {g.reasons.length ? (
                        <ul style={{ margin: 0, paddingLeft: 18 }}>
                          {g.reasons.map((r) => (
                            <li key={r}>{r}</li>
                          ))}
                        </ul>
                      ) : (
                        'No reasons given'
                      )}
                    </dd>
                  </dl>
                </div>
              );
            })}
          </div>

          <div className={s.card}>
            <h4 className={s.h3}>Unmatched ({draft.unmatched.length})</h4>
            {draft.unmatched.length === 0 ? (
              <p className={s.p}>Everyone eligible has a seat in the draft.</p>
            ) : (
              <>
                <p className={s.p}>These guests stay waitlisted and get an honest note. Nothing about their constraints is relaxed without their opt-in.</p>
                <div className={s.tableWrap}>
                  <table className={s.table}>
                    <thead>
                      <tr>
                        <th scope="col">Ref</th>
                        <th scope="col">Reason</th>
                      </tr>
                    </thead>
                    <tbody>
                      {draft.unmatched.map((u) => (
                        <tr key={u.ref}>
                          <td className={s.mono}>{u.ref}</td>
                          <td>{u.reason}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>

          <div className={s.card}>
            <h4 className={s.h3}>Approve and release</h4>
            <p className={s.p}>
              Approval happens once. Offers then go out automatically at the release time, and anonymous previews are shown to each group.
            </p>
            <AdminAction
              action="match.approve"
              label="Approve draft"
              variant="primary"
              disabled={draft.groups.length === 0}
              confirm={`Approve ${draft.groups.length} ${draft.groups.length === 1 ? 'group' : 'groups'} (seed ${draft.seed})? This cannot be rerun.`}
              doneText="Approved."
            />
          </div>
        </>
      )}

      {!draft && !approved && <p className={s.p}>No draft yet. It is generated automatically when registration closes, or now with the button above.</p>}
    </div>
  );
}
