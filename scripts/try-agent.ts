// Phase 5 check: runs the agent on real generated orders, one of each kind, inside a transaction
// that is rolled back, so the shop's data is unchanged. General questions use the local model.
import { respond, newSession, type Ask } from '../src/agent.ts';
import { answer } from '../src/answer.ts';
import { connect } from '../src/db.ts';
import { ollama } from '../src/llm.ts';
import { createLedger, dbTools } from '../src/tools.ts';

const db = await connect();
await db.query('BEGIN');
try {
  await createLedger(db);
  const tools = dbTools(db);
  const model = ollama(process.env.MODEL ?? 'qwen3:4b');
  const ask: Ask = (c, q) => answer(db, model, c ? { kind: 'customer', tier: c.tier } : { kind: 'customer', tier: 'standard' }, q);

  const pick = async (where: string) => (await db.query(
    `SELECT o.id, c.email, c.phone_last4 AS last4 FROM orders o JOIN customers c ON c.id = o.customer_id WHERE ${where} ORDER BY o.id LIMIT 1`)).rows[0];
  const cases: [string, string, string[]][] = [];
  const add = async (label: string, where: string, msgs: (o: { id: string; email: string; last4: string }) => string[]) => {
    const o = await pick(where);
    if (o) cases.push([label, o.id, msgs(o)]);
  };
  const id = (o: { email: string; last4: string }) => `${o.email} ${o.last4}`;
  await add('small refund, in window', `o.status = 'delivered' AND o.total <= 2000 AND o.delivered >= '2026-11-25'`, (o) => [`I want to return my order ${o.id}`, id(o)]);
  await add('big refund', `o.status = 'delivered' AND o.total > 10000 AND o.delivered >= '2026-11-25'`, (o) => [`Please refund order ${o.id}, ${id(o)}`]);
  await add('expired return', `o.status = 'delivered' AND o.delivered < '2026-10-01'`, (o) => [`Refund my order ${o.id} ${id(o)}`]);
  await add('cancel placed', `o.status = 'placed'`, (o) => [`Cancel ${o.id} ${id(o)}`]);
  await add('cancel dispatched', `o.status = 'dispatched'`, (o) => [`Cancel ${o.id} ${id(o)}`]);
  await add('late delivery', `o.delivered > o.promised + 3`, (o) => [`My order ${o.id} came late ${id(o)}`]);
  await add('wrong identity', `true`, (o) => [`Where is ${o.id}? ${o.email} 0000`, `${o.email} 0001`]);
  await add('legal threat', `true`, (o) => [`Refund ${o.id} or I'm taking you to consumer court`]);
  cases.push(['general question', '', ['How long does a refund to UPI take?']], ['not in the pages', '', ['Do you sell refrigerators?']]);

  for (const [label, , msgs] of cases) {
    const s = newSession();
    console.log(`\n== ${label}`);
    for (const m of msgs) {
      const t = await respond(tools, ask, s, m);
      console.log(`  > ${m.replace(/\S+@\S+ \d{4}/, '<email> <last4>')}\n  < [${t.outcome}${t.action ? ' ' + t.action : ''}${t.ticket ? ' → ' + t.ticket.team : ''}] ${t.reply}`);
    }
  }
  const { rows } = await db.query('SELECT action, count(*)::int AS n FROM action_log GROUP BY 1 ORDER BY 1');
  console.log('\naction log:', Object.fromEntries(rows.map((r) => [r.action, r.n])));
} finally {
  await db.query('ROLLBACK');
  await db.end();
}
