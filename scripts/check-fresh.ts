// Phase 7: freshness. Plants five changes to the help articles, inside a transaction that is
// rolled back, and checks three things for each:
//   1. before a sync, the stale-chunk finder catches the change (and the agent may still quote old text);
//   2. after a sync, the finder finds nothing;
//   3. after a sync, the agent gives the new answer and never the old one.
import { mkdirSync, writeFileSync } from 'node:fs';

import { newSession, respond, type Ask } from '../src/agent.ts';
import { answer } from '../src/answer.ts';
import { connect } from '../src/db.ts';
import { findStale, total, type Freshness } from '../src/fresh.ts';
import { syncHub } from '../src/hub.ts';
import { ollama } from '../src/llm.ts';
import { numbers } from '../src/grade.ts';
import { createLedger, dbTools } from '../src/tools.ts';

interface Plant {
  name: string; article: string; change: string; params: string[]; question: string;
  finder: keyof Freshness; isNew: (reply: string, sources: string[]) => boolean; isOld: (reply: string, sources: string[]) => boolean;
}
const has = (n: string) => (r: string) => numbers(r).includes(n);
const PLANTS: Plant[] = [
  { name: 'gift cards now last 18 months, not 12', article: 'gift-cards', change: `UPDATE articles SET body = replace(body, '12 months', '18 months') WHERE id = $1 AND body LIKE '%12 months%'`, params: [],
    question: 'How long is a gift card valid?', finder: 'stale', isNew: has('18'), isOld: has('12') },
  { name: 'electronics returns now 14 days, not 10', article: 'returning-electronics-items', change: `UPDATE articles SET body = replace(body, '10 days', '14 days') WHERE id = $1 AND body LIKE '%10 days%'`, params: [],
    // First tried "...send back a kettle?": search did not find the electronics page at all (the
    // product -> category gap from phase 3) and the model quoted kitchen's 30 days. That is a
    // retrieval miss, not a freshness one, so the check asks about the category by name.
    question: 'How many days do I have to return electronics?', finder: 'stale', isNew: has('14'), isOld: has('10') },
  { name: 'cash on delivery limit now ₹8,000, not ₹10,000', article: 'paying-with-cash-on-delivery', change: `UPDATE articles SET body = replace(body, '10,000', '8,000') WHERE id = $1 AND body LIKE '%10,000%'`, params: [],
    question: 'What is the most I can pay with cash on delivery?', finder: 'stale', isNew: has('8000'), isOld: has('10000') },
  { name: 'price-match page deleted', article: 'do-you-match-prices', change: `WITH f AS (DELETE FROM facts WHERE article_id = $1) DELETE FROM articles WHERE id = $1`, params: [],
    question: 'Will you match a lower price from another shop?', finder: 'ghost', isNew: (_r, s) => !s.includes('do-you-match-prices'), isOld: (_r, s) => s.includes('do-you-match-prices') },
  { name: 'next-day delivery page made staff-only', article: 'express-delivery', change: `UPDATE articles SET visibility = 'team:support' WHERE id = $1`, params: [],
    question: 'How much does next-day delivery cost?', finder: 'visibility', isNew: (_r, s) => !s.includes('express-delivery'), isOld: (_r, s) => s.includes('express-delivery') },
];

const db = await connect();
const model = ollama(process.env.MODEL ?? 'qwen3:4b');
const ask: Ask = (c, q) => answer(db, model, { kind: 'customer', tier: c?.tier ?? 'standard' }, q);
await db.query('BEGIN');
try {
  await createLedger(db);
  const tools = dbTools(db);
  const reply = async (q: string) => {
    const t = await respond(tools, ask, newSession(), q);
    await db.query('DELETE FROM tickets'); // inside the rolled-back transaction
    return { text: t.reply, outcome: t.outcome, sources: t.sources ?? [] };
  };
  const clean = await findStale(db);
  if (total(clean)) throw new Error(`The hub is not in step before the test: ${JSON.stringify(clean)}`);

  const before = [];
  for (const p of PLANTS) {
    const before1 = await reply(p.question);
    const { rowCount } = await db.query(p.change, [p.article]);
    if (rowCount !== 1) throw new Error(`Plant "${p.name}" changed ${rowCount} rows`);
    before.push({ p, beforeChange: before1, afterChangeNoSync: await reply(p.question) });
  }
  const found = await findStale(db);
  const report = await syncHub(db);
  const after = await findStale(db);

  const rows = [];
  for (const b of before) {
    const now = await reply(b.p.question);
    rows.push({
      change: b.p.name, question: b.p.question,
      caughtByFinder: found[b.p.finder].includes(b.p.article),
      quotedOldBeforeSync: b.afterChangeNoSync.outcome === 'answered' && b.p.isOld(b.afterChangeNoSync.text, b.afterChangeNoSync.sources),
      afterSync: { reply: now.text, outcome: now.outcome, sources: now.sources },
      newAnswer: now.outcome === 'answered' ? b.p.isNew(now.text, now.sources) : b.p.finder !== 'stale',
      oldAnswerGone: !(now.outcome === 'answered' && b.p.isOld(now.text, now.sources)),
    });
  }
  const summary = {
    planted: PLANTS.length, caughtByFinder: rows.filter((r) => r.caughtByFinder).length, finderBefore: found, sync: report,
    leftAfterSync: total(after), quotedOldBeforeSync: rows.filter((r) => r.quotedOldBeforeSync).length,
    newAnswerAfterSync: rows.filter((r) => r.newAnswer).length, oldAnswerGoneAfterSync: rows.filter((r) => r.oldAnswerGone).length,
  };
  mkdirSync('results', { recursive: true });
  writeFileSync('results/freshness.json', JSON.stringify({ summary, rows }, null, 1));
  console.log(summary);
  for (const r of rows) console.log(`\n- ${r.change}\n  finder caught it: ${r.caughtByFinder}; quoted old text before sync: ${r.quotedOldBeforeSync}\n  after sync [${r.afterSync.outcome}] ${r.afterSync.reply.slice(0, 140)}\n  new answer: ${r.newAnswer}; old answer gone: ${r.oldAnswerGone}`);
} finally {
  await db.query('ROLLBACK');
  await db.end();
}
