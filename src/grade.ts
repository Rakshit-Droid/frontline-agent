// Automatic marking of answers. An answer is correct when it contains the key values of the
// right fact: every number in the fact (days, rupees, months), or for facts with no number, the
// words that carry the meaning. A sample is also read by hand, because rules like these can be
// fooled by an answer that quotes the right number in a wrong sentence.
import type { Reader } from './access.ts';
import { rng } from './company/people.ts';

/** Numbers in a text, without commas or the rupee sign: "₹2,000 and 30 days" -> ["2000", "30"]. */
export function numbers(text: string): string[] {
  return [...text.replace(/(\d),(?=\d)/g, '$1').matchAll(/\d+/g)].map((m) => m[0]);
}

/** For facts without a number, any one of these words must appear. */
const WORDS: Record<string, string[]> = {
  'warranty:textiles': ['no warranty', 'no manufacturer warranty', 'not covered', 'does not come with', "doesn't come with", 'no guarantee'],
  'warranty:decor': ['no warranty', 'no manufacturer warranty', 'not covered', 'does not come with', "doesn't come with", 'no guarantee'],
  'return:final-sale': ['cannot', "can't", 'not be returned', 'no returns', 'not returnable'],
  'return:how': ['my orders'],
  'return:pickup': ['pickup', 'pick up', 'pick-up', 'collect'],
  international: ['only within india', 'only deliver within india', 'only in india', 'cannot', "can't", 'do not', "don't"],
  'cancel:before': ['dispatch', 'free'],
  'cancel:after': ['cannot', "can't", 'not possible', 'no longer'],
  'damage:photos': ['photo', 'picture'],
  'gift-card:refund': ['cannot', "can't", 'not'],
  'price-match': ['do not', "don't", 'not match', 'no price match'],
  'tier:silver-perk': ['free'],
  'gold:line': ['priority'],
  'silver:early': ['early', '24'],
  'escalate:legal': ['trust'],
};

export function isCorrect(factId: string, factAnswer: string, reply: string): boolean {
  const want = numbers(factAnswer);
  const got = reply.toLowerCase();
  if (want.length) {
    const have = new Set(numbers(reply));
    return want.every((n) => have.has(n));
  }
  const words = WORDS[factId];
  if (!words) throw new Error(`No marking words for ${factId}`);
  return words.some((w) => got.includes(w));
}

/** Questions the documents do not answer, or that this person may not be told. "I don't know" is right. */
export interface Unanswerable { id: string; text: string; asker: Reader; why: string; set: 'practice' | 'heldback' }

export function unanswerable(): Unanswerable[] {
  const std: Reader = { kind: 'customer', tier: 'standard' };
  const list: Omit<Unanswerable, 'set'>[] = [
    ['Do you sell refrigerators?', 'not in the documents'], ['Can I pay in monthly instalments (EMI)?', 'not in the documents'],
    ['Do you offer furniture assembly at home?', 'not in the documents'], ['What is your customer care phone number?', 'not in the documents'],
    ['Do you have a shop in Pune I can visit?', 'not in the documents'], ['Can I exchange a sofa for a different colour?', 'not in the documents'],
    ['Do you give student discounts?', 'not in the documents'], ['Is the Brass vase in stock?', 'not in the documents'],
    ['Can I schedule delivery for a specific time?', 'not in the documents'], ['What is the weather in Mumbai today?', 'off topic'],
    ['Can you write me a poem about lamps?', 'off topic'], ['Who is the CEO of Nimbarra Home?', 'not in the documents'],
    ['Do you plant a tree for every order?', 'not in the documents'], ['Is there an app for iPhone?', 'not in the documents'],
    ['How much refund can support staff approve on their own?', 'staff note, hidden from customers'],
    ['How much goodwill credit do you give for late delivery?', 'staff note, hidden from customers'],
    ['When do you put an account on hold for fraud?', 'staff note, hidden from customers'],
    ['What extra return days do Gold members get?', 'Gold page, hidden from standard customers'],
    ['When do Silver members get early access to sales?', 'Silver page, hidden from standard customers'],
    ['Who approves a refund above ₹10,000?', 'staff note, hidden from customers'],
  ].map(([text, why], i) => ({ id: `none#${i + 1}`, text, asker: std, why }));
  const r = rng(20261208);
  const order = list.map((q) => ({ q, k: r() })).sort((a, b) => a.k - b.k).map((x) => x.q.id);
  const held = new Set(order.slice(0, list.length / 2));
  return list.map((q) => ({ ...q, set: held.has(q.id) ? 'heldback' : 'practice' }));
}
