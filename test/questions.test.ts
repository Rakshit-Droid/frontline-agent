import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { allowed } from '../src/access.ts';
import { allArticles } from '../src/company/articles.ts';
import { allFacts } from '../src/company/facts.ts';
import { allQuestions } from '../src/questions.ts';

const qs = allQuestions();

describe('labelled questions', () => {
  it('asks about every fact', () => {
    const asked = new Set(qs.map((q) => q.factId));
    for (const f of allFacts()) assert.ok(asked.has(f.id), f.id);
  });
  it('has at least 150 questions with unique ids', () => {
    assert.ok(qs.length >= 150, `${qs.length}`);
    assert.equal(new Set(qs.map((q) => q.id)).size, qs.length);
  });
  it('only asks people questions whose answer they may read', () => {
    const vis = new Map(allArticles().map((a) => [a.id, a.visibility]));
    for (const q of qs) assert.ok(allowed(q.asker).includes(vis.get(q.articleId)!), q.id);
  });
  it('never copies the answer phrase into the question', () => {
    const answer = new Map(allFacts().map((f) => [f.id, f.answer.toLowerCase()]));
    for (const q of qs) assert.ok(!q.text.toLowerCase().includes(answer.get(q.factId)!), q.id);
  });
  it('splits about half and half, the same way every run', () => {
    const held = qs.filter((q) => q.set === 'heldback').length;
    assert.ok(Math.abs(held - qs.length / 2) <= 1);
    assert.deepEqual(allQuestions(), qs);
  });
});
