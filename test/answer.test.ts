import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { DONT_KNOW, prompt, readReply } from '../src/answer.ts';
import { allFacts } from '../src/company/facts.ts';
import { isCorrect, numbers, unanswerable } from '../src/grade.ts';
import type { Hit } from '../src/hub.ts';

const hit = (articleId: string, text: string): Hit => ({ chunkId: 1, articleId, visibility: 'public', text, distance: 0.2 });
const hits = [hit('gift-cards', 'Gift cards are valid for 12 months.'), hit('express-delivery', 'Next-day delivery for ₹199.')];

describe('readReply', () => {
  it('accepts a known answer that cites given sources', () => {
    assert.deepEqual(readReply('{"known":true,"answer":"They last 12 months.","sources":[1]}', hits), { known: true, text: 'They last 12 months.', cited: ['gift-cards'] });
  });
  it('turns everything doubtful into "I don\'t know"', () => {
    const cases: [string, string | undefined][] = [
      ['not json', 'not valid JSON'],
      ['{"known":false,"answer":"x","sources":[]}', undefined],
      ['{"known":true,"answer":"","sources":[1]}', 'empty answer'],
      ['{"known":true,"answer":"Yes.","sources":[]}', 'cited no source'],
      ['{"known":true,"answer":"Yes.","sources":[3]}', 'cited a source it was not given'],
    ];
    for (const [raw, why] of cases) {
      const a = readReply(raw, hits);
      assert.equal(a.known, false, raw);
      assert.equal(a.text, DONT_KNOW);
      assert.equal(a.rejected, why, raw);
    }
  });
  it('numbers the sources in the prompt the same way it reads them back', () => {
    const p = prompt('When does my gift card expire?', hits);
    assert.ok(p.includes('[1] Gift cards') && p.includes('[2] Next-day'));
  });
});

describe('isCorrect', () => {
  it('compares numbers, ignoring commas and the rupee sign', () => {
    assert.deepEqual(numbers('up to ₹10,000 in 7 days'), ['10000', '7']);
    assert.ok(isCorrect('cod:limit', 'up to ₹10,000', 'Cash on delivery works for orders up to Rs 10000.'));
    assert.ok(!isCorrect('cod:limit', 'up to ₹10,000', 'Cash on delivery works for orders up to ₹5,000.'));
  });
  it('needs every number of the fact', () => {
    assert.ok(!isCorrect('refund-days:UPI', '2 to 3 business days', 'It takes about 3 days.'));
  });
  it('marks a wrong yes or no as wrong, even with the right number', () => {
    // Electronics have 10 days; the lamp came three weeks ago, so the answer must be no.
    assert.ok(!isCorrect('return-window:electronics', 'within 10 days of delivery', 'Yes, you can return it within 10 days of delivery.', 'return-window:electronics#2'));
    assert.ok(isCorrect('return-window:electronics', 'within 10 days of delivery', "Sorry, it's too late: electronics can't be returned after 10 days.", 'return-window:electronics#2'));
    // Furniture has 30 days, so three weeks is fine.
    assert.ok(isCorrect('return-window:furniture', 'within 30 days of delivery', 'Yes, you have 30 days from delivery.', 'return-window:furniture#2'));
  });
  it('accepts the right yes or no to a one-case question without the limit repeated', () => {
    assert.ok(isCorrect('cod:limit', 'up to ₹10,000', 'No, you cannot pay cash for a ₹15,000 order.', 'cod:limit#1'));
    assert.ok(!isCorrect('cod:limit', 'up to ₹10,000', 'Yes, cash on delivery is fine for that.', 'cod:limit#1'));
    assert.ok(isCorrect('refund-limit:lead', 'up to ₹10,000 need a team lead', 'Yes, you need a team lead for a ₹9,000 refund.', 'refund-limit:lead#2'));
  });
  it('catches a "yes" that contradicts itself about a warranty', () => {
    assert.ok(!isCorrect('warranty:kitchen', '6-month warranty', 'Yes, knives do not come with a manufacturer warranty, it is 6 months.'));
    assert.ok(!isCorrect('warranty:textiles', 'no manufacturer warranty', 'Yes, your bedsheets are covered by a warranty.', 'warranty:textiles#1'));
    assert.ok(isCorrect('warranty:textiles', 'no manufacturer warranty', 'No, textiles come with no manufacturer warranty.', 'warranty:textiles#1'));
  });
  it('has marking words for every fact without a number', () => {
    for (const f of allFacts()) assert.doesNotThrow(() => isCorrect(f.id, f.answer, 'x'), f.id);
  });
  it('marks the fact\'s own answer as correct', () => {
    for (const f of allFacts()) assert.ok(isCorrect(f.id, f.answer, f.answer), f.id);
  });
});

describe('unanswerable questions', () => {
  it('splits 20 questions in half, the same way each run', () => {
    const u = unanswerable();
    assert.equal(u.length, 20);
    assert.equal(u.filter((q) => q.set === 'practice').length, 10);
    assert.deepEqual(unanswerable(), u);
  });
});
