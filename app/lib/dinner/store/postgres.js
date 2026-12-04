// lib/dinner/store/postgres.js
// Postgres store on DATABASE_URL (Supabase). Tables live in the `dinner`
// schema (db/dinner/001_init.sql). Capacity safety comes from two things:
// every mutating flow takes `select ... for update` on its event row first,
// and the unique indexes refuse a second live seat or a duplicate job even if
// a code path forgets the lock.
//
// prepare:false because the Supabase transaction pooler (port 6543) does not
// support prepared statements. Every query is parameterised by the driver's
// tagged template; nothing is ever concatenated into SQL.

import { TABLES, snake } from '../tables.js';
import { UniqueViolation } from '../errors.js';

function toRow(table, obj) {
  const { cols } = TABLES[table];
  const row = {};
  const data = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined) continue;
    if (cols.includes(k)) row[snake(k)] = v;
    else data[k] = v;
  }
  return { row, data };
}

function fromRow(table, row) {
  if (!row) return null;
  const out = { ...(row.data || {}) };
  for (const c of TABLES[table].cols) {
    const v = row[snake(c)];
    out[c] = v instanceof Date ? v.toISOString() : v ?? null;
  }
  return out;
}

function wrapUnique(table, err) {
  if (err && err.code === '23505') return new UniqueViolation(table);
  return err;
}

function makeRepo(sql, inTx) {
  const where = (table, w) => {
    const conds = [];
    for (const [k, v] of Object.entries(w)) {
      if (v === undefined) continue;
      if (!TABLES[table].cols.includes(k)) throw new Error(`find on non-column ${table}.${k}`);
      const col = sql(snake(k));
      if (Array.isArray(v)) conds.push(sql`${col} in ${sql(v)}`);
      else if (v === null) conds.push(sql`${col} is null`);
      else conds.push(sql`${col} = ${v}`);
    }
    if (!conds.length) return sql`true`;
    return conds.reduce((acc, c) => sql`${acc} and ${c}`);
  };
  const emptyIn = (w) => Object.values(w).some((v) => Array.isArray(v) && v.length === 0);

  return {
    kind: 'postgres',
    async get(table, id) {
      const [row] = await sql`select * from ${sql(TABLES[table].sql)} where id = ${id}`;
      return fromRow(table, row);
    },
    async find(table, w = {}) {
      if (emptyIn(w)) return [];
      const rows = await sql`select * from ${sql(TABLES[table].sql)} where ${where(table, w)} order by id`;
      return rows.map((r) => fromRow(table, r));
    },
    async insert(table, obj) {
      const { row, data } = toRow(table, obj);
      row.data = JSON.stringify(data);
      const run = (s) => s`insert into ${s(TABLES[table].sql)} ${s(row)} returning *`;
      try {
        // A savepoint, so a unique violation the caller handles does not
        // abort the surrounding transaction.
        const [out] = inTx ? await sql.savepoint((s) => run(s)) : await run(sql);
        return fromRow(table, out);
      } catch (err) {
        throw wrapUnique(table, err);
      }
    },
    async update(table, id, patch) {
      const { row, data } = toRow(table, patch);
      delete row.id;
      const json = JSON.stringify(data);
      const run = (s) =>
        Object.keys(row).length
          ? s`update ${s(TABLES[table].sql)} set ${s(row)}, data = data || ${json}::jsonb where id = ${id} returning *`
          : s`update ${s(TABLES[table].sql)} set data = data || ${json}::jsonb where id = ${id} returning *`;
      try {
        const [out] = inTx ? await sql.savepoint((s) => run(s)) : await run(sql);
        return fromRow(table, out);
      } catch (err) {
        throw wrapUnique(table, err);
      }
    },
    async remove(table, w) {
      if (emptyIn(w)) return 0;
      const res = await sql`delete from ${sql(TABLES[table].sql)} where ${where(table, w)}`;
      return res.count;
    },
    async lockEvent(eventId) {
      await sql`select id from dinner.events where id = ${eventId} for update`;
    },
    // skip locked: two cron invocations overlapping never claim the same job.
    async claimJobs(nowIso, limit, leaseUntilIso) {
      const rows = await sql`
        update dinner.jobs set status = 'running', lease_until = ${leaseUntilIso}, attempts = attempts + 1
        where id in (
          select j.id from dinner.jobs j
          where j.run_at <= ${nowIso}
            and (j.status = 'pending' or (j.status = 'running' and j.lease_until < ${nowIso}))
            and not exists (select 1 from dinner.events e where e.id = j.event_id and e.paused)
          order by j.run_at, j.id
          limit ${limit}
          for update skip locked
        )
        returning *`;
      return rows.map((r) => fromRow('jobs', r)).sort((a, b) => (a.runAt < b.runAt ? -1 : 1));
    },
  };
}

export async function createPostgresStore(url) {
  const { default: postgres } = await import('postgres');
  const sql = postgres(url, {
    max: 3,
    prepare: false,
    idle_timeout: 20,
    connect_timeout: 10,
    connection: { search_path: 'dinner' },
    onnotice: () => {},
  });
  return {
    kind: 'postgres',
    tx(fn) {
      return sql.begin((tsql) => fn(makeRepo(tsql, true)));
    },
    async close() {
      await sql.end({ timeout: 5 });
    },
  };
}
