// Phase 2 checks on the real hub. Read-only in effect: the sync test runs inside a transaction
// that is rolled back, so the hub is left exactly as it was.
//  1. Leaks: every kind of reader asks every question we can think of (every fact answer, every
//     article title); no result may come from a document that reader can't see.
//  2. Sync: edit one article, delete one, and make a public one internal; after a sync the old
//     text is gone, the deleted one leaves no chunks, and customers no longer find the hidden one.
import { allowed, READERS, readerName } from '../src/access.ts';
import { allFacts } from '../src/company/facts.ts';
import { connect } from '../src/db.ts';
import { MODES, search, syncHub } from '../src/hub.ts';

const db = await connect();
const { rows: titles } = await db.query('SELECT title FROM articles');
const questions = [...allFacts().map((f) => f.answer), ...titles.map((r) => r.title as string)];

let failures = 0;
for (const r of READERS) {
  const ok = new Set<string>(allowed(r));
  let results = 0, leaks = 0;
  for (const mode of MODES) {
    for (const q of questions) {
      for (const hit of await search(db, r, q, 10, mode)) {
        results++;
        if (!ok.has(hit.visibility)) leaks++;
      }
    }
  }
  failures += leaks;
  console.log(`${readerName(r).padEnd(18)} ${questions.length} questions x ${MODES.length} search modes, ${results} results, ${leaks} leaks`);
}

await db.query('BEGIN');
try {
  await db.query("UPDATE articles SET body = body || ' Returns now need the original receipt.' WHERE id = 'returning-kitchen-items'");
  await db.query("DELETE FROM facts WHERE article_id = 'gift-cards'");
  await db.query("DELETE FROM articles WHERE id = 'gift-cards'");
  await db.query("UPDATE articles SET visibility = 'team:support' WHERE id = 'do-you-match-prices'");
  const report = await syncHub(db);
  const { rows: [k] } = await db.query("SELECT count(*)::int AS n FROM chunks WHERE article_id = 'returning-kitchen-items' AND text LIKE '%original receipt%'");
  const { rows: [g] } = await db.query("SELECT count(*)::int AS n FROM chunks WHERE article_id = 'gift-cards'");
  const customerHits = await search(db, { kind: 'customer', tier: 'gold' }, 'Do you match prices?', 10);
  const agentHits = await search(db, { kind: 'agent' }, 'Do you match prices?', 3);
  const checks = {
    'sync re-embedded exactly the one edited article': report.updated === 1,
    'sync removed the deleted article\'s chunks': report.removed >= 1 && g.n === 0,
    'the edited text is now in the hub': k.n === 1,
    'customers no longer find the page made internal': !customerHits.some((h) => h.articleId === 'do-you-match-prices'),
    'the support agent still finds it': agentHits.some((h) => h.articleId === 'do-you-match-prices'),
  };
  console.log('\nSync report:', report);
  for (const [name, pass] of Object.entries(checks)) {
    console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}`);
    if (!pass) failures++;
  }
} finally {
  await db.query('ROLLBACK');
  await db.end();
}
if (failures) process.exitCode = 1;
console.log(failures ? `\n${failures} problems.` : '\nNo leaks, and sync works. (Changes were rolled back.)');
