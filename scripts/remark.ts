// Re-marks saved answers with the current marking rules, without asking the model again.
// Usage: node scripts/remark.ts results/answers-practice-qwen3-4b.json [...more files]
import { readFileSync, writeFileSync } from 'node:fs';

import { isCorrect } from '../src/grade.ts';

for (const file of process.argv.slice(2)) {
  const data = JSON.parse(readFileSync(file, 'utf8'));
  for (const r of data.rows) {
    if (r.kind !== 'answerable') continue;
    r.correct = r.known && isCorrect(r.id.split('#')[0], r.expected, r.reply, r.id);
  }
  const ans = data.rows.filter((r: { kind: string }) => r.kind === 'answerable');
  data.summary.correct = ans.filter((r: { correct: boolean }) => r.correct).length;
  data.summary.wrongButConfident = ans.filter((r: { known: boolean; correct: boolean }) => r.known && !r.correct).length;
  data.summary.citedRightArticle = ans.filter((r: { correct: boolean; citedRight: boolean }) => r.correct && r.citedRight).length;
  writeFileSync(file, JSON.stringify(data, null, 1));
  const s = data.summary;
  console.log(`${s.model}: correct ${s.correct}/${s.answerable}, wrong but confident ${s.wrongButConfident}, "I don't know" ${s.saidDontKnow}, refused ${s.refusedCorrectly}/${s.refuse}, ${(s.medianMs / 1000).toFixed(1)} s`);
}
