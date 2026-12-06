// Phase 2: builds or updates the knowledge hub from the articles table. Safe to run again:
// unchanged articles are skipped.
import { connect } from '../src/db.ts';
import { createHub, syncHub } from '../src/hub.ts';

const db = await connect();
await createHub(db);
const t = performance.now();
await db.query('BEGIN');
const report = await syncHub(db);
await db.query('COMMIT');
await db.query('ANALYZE chunks');
const { rows } = await db.query('SELECT visibility, count(*)::int AS n FROM chunks GROUP BY 1 ORDER BY 2 DESC');
const { rows: [s] } = await db.query("SELECT count(*)::int AS n, pg_size_pretty(pg_relation_size('chunks_hnsw')) AS index FROM chunks");
await db.end();
console.log(`Synced in ${((performance.now() - t) / 1000).toFixed(1)} s:`, report);
console.log(`${s.n} chunks, HNSW index ${s.index}.`, Object.fromEntries(rows.map((r) => [r.visibility, r.n])));
