// Phase 0: creates the `frontline` database, turns on pgvector and checks a nearest-neighbour
// search works. Safe to run again.
import { connect, DB_NAME } from '../src/db.ts';

const admin = await connect('postgres');
const { rowCount } = await admin.query('SELECT 1 FROM pg_database WHERE datname = $1', [DB_NAME]);
if (!rowCount) {
  await admin.query(`CREATE DATABASE ${DB_NAME}`);
  console.log(`Created database ${DB_NAME}.`);
} else {
  console.log(`Database ${DB_NAME} already exists.`);
}
await admin.end();

const db = await connect();
await db.query('CREATE EXTENSION IF NOT EXISTS vector');
const { rows: [v] } = await db.query("SELECT extversion FROM pg_extension WHERE extname = 'vector'");
console.log(`pgvector ${v.extversion} is on.`);

// Smoke test in a transaction that is rolled back, so nothing is left behind.
await db.query('BEGIN');
await db.query('CREATE TEMP TABLE smoke (id int, v vector(3)) ON COMMIT DROP');
await db.query("INSERT INTO smoke VALUES (1, '[1,0,0]'), (2, '[0,1,0]'), (3, '[0.9,0.1,0]')");
const { rows } = await db.query("SELECT id FROM smoke ORDER BY v <=> '[1,0,0]' LIMIT 2");
await db.query('ROLLBACK');
await db.end();

const ids = rows.map((r) => r.id).join(', ');
if (ids !== '1, 3') throw new Error(`Smoke test expected 1, 3 but got ${ids}.`);
console.log('Smoke test passed: the nearest neighbours of [1,0,0] are rows 1 and 3.');
