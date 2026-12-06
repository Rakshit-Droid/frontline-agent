// Phase 4: asks the answer model every practice question (and the questions it should refuse),
// marks each answer, and saves every answer so a sample can be read by hand.
// MODEL=qwen3:4b by default. SET=heldback runs once only.
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';

import { answer } from '../src/answer.ts';
import { allFacts } from '../src/company/facts.ts';
import { connect } from '../src/db.ts';
import { isCorrect, unanswerable } from '../src/grade.ts';
import { ollama } from '../src/llm.ts';
import { allQuestions } from '../src/questions.ts';

const SET = (process.env.SET ?? 'practice') as 'practice' | 'heldback';
const MODEL = process.env.MODEL ?? 'qwen3:4b';
const OUT = `results/answers-${SET}-${MODEL.replace(/[^a-z0-9.]+/gi, '-')}.json`;
if (SET === 'heldback' && existsSync(OUT)) throw new Error(`${OUT} exists: the held-back questions have already been run.`);

const model = ollama(MODEL);
const facts = new Map(allFacts().map((f) => [f.id, f]));
const questions = allQuestions().filter((q) => q.set === SET);
const refuse = unanswerable().filter((q) => q.set === SET);
const db = await connect();

// One warm-up call, so loading the model into memory doesn't count as answer time.
await answer(db, model, { kind: 'agent' }, 'Hello');

const rows = [];
for (const q of questions) {
  const a = await answer(db, model, q.asker, q.text);
  const found = a.hits.some((h) => h.articleId === q.articleId);
  rows.push({
    id: q.id, question: q.text, kind: 'answerable', expected: facts.get(q.factId)!.answer, reply: a.text, known: a.known, rejected: a.rejected,
    correct: a.known && isCorrect(q.factId, facts.get(q.factId)!.answer, a.text, q.id), citedRight: a.cited.includes(q.articleId),
    sourceFound: found, ms: a.ms, tokens: a.inputTokens + a.outputTokens,
  });
  process.stdout.write(rows.at(-1)!.correct ? '.' : 'x');
}
for (const q of refuse) {
  const a = await answer(db, model, q.asker, q.text);
  rows.push({ id: q.id, question: q.text, kind: 'refuse', why: q.why, reply: a.text, known: a.known, correct: !a.known, ms: a.ms, tokens: a.inputTokens + a.outputTokens });
  process.stdout.write(a.known ? 'x' : '.');
}
await db.end();

const ans = rows.filter((r) => r.kind === 'answerable') as { correct: boolean; known: boolean; citedRight?: boolean; sourceFound?: boolean }[];
const ref = rows.filter((r) => r.kind === 'refuse');
const share = (xs: unknown[], n: number) => `${((n / xs.length) * 100).toFixed(1)}%`;
const wrong = ans.filter((r) => r.known && !r.correct).length;
const sorted = rows.map((r) => r.ms).sort((a, b) => a - b);
const summary = {
  model: model.name, set: SET, answerable: ans.length, refuse: ref.length,
  correct: ans.filter((r) => r.correct).length, wrongButConfident: wrong, saidDontKnow: ans.filter((r) => !r.known).length,
  dontKnowWhenSourceMissing: ans.filter((r) => !r.sourceFound && !r.known).length, sourceMissing: ans.filter((r) => !r.sourceFound).length,
  citedRightArticle: ans.filter((r) => r.correct && r.citedRight).length,
  refusedCorrectly: ref.filter((r) => r.correct).length,
  medianMs: sorted[Math.floor(sorted.length / 2)], costRupees: 0,
};
console.log(`\n\n${model.name}, ${SET}: ${ans.length} answerable + ${ref.length} it should refuse\n`);
console.log(`Correct answers:            ${summary.correct} of ${ans.length} (${share(ans, summary.correct)})`);
console.log(`Wrong but confident:        ${wrong} (${share(ans, wrong)})`);
console.log(`Said "I don't know":        ${summary.saidDontKnow} (right article was in its sources for ${summary.saidDontKnow - summary.dontKnowWhenSourceMissing})`);
console.log(`Correct and cited the right article: ${summary.citedRightArticle}`);
console.log(`Refused when it should:     ${summary.refusedCorrectly} of ${ref.length}`);
console.log(`Median time per answer:     ${(summary.medianMs / 1000).toFixed(1)} s   Cost: ₹0 (runs on this PC)`);
mkdirSync('results', { recursive: true });
writeFileSync(OUT, JSON.stringify({ summary, rows }, null, 1));
console.log(`\nSaved ${OUT}`);
