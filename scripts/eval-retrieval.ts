// Phase 3: how often each search mode puts the right article first, in the top 3 and in the top 5,
// for every labelled question, asked as the person who would ask it. SET=heldback runs once only.
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';

import { readerName } from '../src/access.ts';
import { connect } from '../src/db.ts';
import { MODES, search, type Mode } from '../src/hub.ts';
import { allQuestions } from '../src/questions.ts';

const SET = (process.env.SET ?? 'practice') as 'practice' | 'heldback';
const OUT = `results/retrieval-${SET}.json`;
if (SET === 'heldback' && existsSync(OUT)) throw new Error(`${OUT} exists: the held-back questions have already been run.`);

const questions = allQuestions().filter((q) => q.set === SET);
const db = await connect();
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];

interface Row { mode: Mode; reader: string; questions: number; top1: number; top3: number; top5: number; mrr: number; medianMs: number }
const rows: Row[] = [];
const misses: Record<Mode, { id: string; question: string; want: string; got: string[] }[]> = { vector: [], keyword: [], hybrid: [] };

for (const mode of MODES) {
  const per = new Map<string, { rank: number; ms: number }[]>();
  for (const q of questions) {
    const t = performance.now();
    const hits = await search(db, q.asker, q.text, 5, mode);
    const ms = performance.now() - t;
    const rank = hits.findIndex((h) => h.articleId === q.articleId) + 1; // 0 = not in top 5
    if (rank !== 1) misses[mode].push({ id: q.id, question: q.text, want: q.articleId, got: hits.slice(0, 3).map((h) => h.articleId) });
    for (const key of ['all', readerName(q.asker)]) per.set(key, [...(per.get(key) ?? []), { rank, ms }]);
  }
  for (const [reader, xs] of per) {
    rows.push({
      mode, reader, questions: xs.length,
      top1: mean(xs.map((x) => +(x.rank === 1))), top3: mean(xs.map((x) => +(x.rank >= 1 && x.rank <= 3))), top5: mean(xs.map((x) => +(x.rank >= 1))),
      mrr: mean(xs.map((x) => (x.rank ? 1 / x.rank : 0))), medianMs: median(xs.map((x) => x.ms)),
    });
  }
}
await db.end();

const pct = (x: number) => `${(x * 100).toFixed(1)}%`;
console.log(`\n${SET} questions: ${questions.length}. "Top 1" = the right article came first.\n`);
console.log('Mode      Reader              Qs   Top 1   Top 3   Top 5    MRR   ms');
for (const r of rows.sort((a, b) => (a.reader === 'all' ? -1 : 0) - (b.reader === 'all' ? -1 : 0) || a.reader.localeCompare(b.reader) || MODES.indexOf(a.mode) - MODES.indexOf(b.mode))) {
  console.log(`${r.mode.padEnd(9)} ${r.reader.padEnd(18)} ${String(r.questions).padStart(3)}  ${pct(r.top1).padStart(6)}  ${pct(r.top3).padStart(6)}  ${pct(r.top5).padStart(6)}  ${r.mrr.toFixed(2)}  ${r.medianMs.toFixed(1)}`);
}
mkdirSync('results', { recursive: true });
writeFileSync(OUT, JSON.stringify({ set: SET, questions: questions.length, rows, misses }, null, 1));
console.log(`\nSaved ${OUT}`);
