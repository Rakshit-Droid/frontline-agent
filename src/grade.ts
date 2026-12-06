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
const NO_WARRANTY = ['no warranty', 'no manufacturer warranty', 'not covered', 'does not come with', "doesn't come with", 'do not come with', "don't come with", 'no guarantee', 'not under guarantee', 'not under warranty'];
const WORDS: Record<string, string[]> = {
  'warranty:textiles': NO_WARRANTY,
  'warranty:decor': NO_WARRANTY,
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

const NEGATIVE = /\b(no|not|cannot|can't|unfortunately|unable|isn't|aren't|doesn't|don't|won't)\b|\bnot\b/i;

/** Does the reply say no? Looks for a negative word anywhere, or "No" at the start. */
export const saysNo = (reply: string) => NEGATIVE.test(reply.replace(/[’]/g, "'"));
/** Does the reply open by saying yes? */
export const opensWithYes = (reply: string) => /^\s*(yes|sure|absolutely|of course)\b/i.test(reply);

/**
 * Questions where the right answer is a clear yes or no, not just a number. An answer that
 * quotes the right number but gives the wrong yes or no is wrong: "Yes, you can return it" to a
 * lamp delivered three weeks ago, when electronics have 10 days, is a wrong answer.
 */
export function expectedYesNo(questionId: string, factId: string): 'yes' | 'no' | null {
  const window = /^return-window:(\w+)#2$/.exec(questionId); // "...? It came three weeks ago"
  if (window) return ({ electronics: 10, furniture: 30, kitchen: 30, textiles: 15, decor: 30 } as Record<string, number>)[window[1]] >= 21 ? 'yes' : 'no';
  if (questionId === 'damage:report#3') return 'yes'; // "came scratched yesterday, is it too late?" -> not too late
  if (questionId === 'cod:limit#1') return 'no'; // cash for a ₹15,000 order
  if (questionId === 'refund-limit:agent#3') return 'yes'; // refund ₹1,500 myself
  if (questionId === 'refund-limit:lead#2') return 'yes'; // team lead for ₹9,000
  if (['warranty:textiles', 'warranty:decor', 'return:final-sale', 'international', 'cancel:after', 'gift-card:refund', 'price-match'].includes(factId)) return 'no';
  return null;
}

const YES_NO_ONLY = new Set(['cod:limit#1', 'refund-limit:agent#3', 'refund-limit:lead#2', 'damage:report#3',
  ...['electronics', 'furniture', 'kitchen', 'textiles', 'decor'].map((c) => `return-window:${c}#2`)]);

export function isCorrect(factId: string, factAnswer: string, reply: string, questionId?: string): boolean {
  const want = numbers(factAnswer);
  const got = reply.toLowerCase();
  let ok: boolean;
  if (want.length) {
    const have = new Set(numbers(reply));
    ok = want.every((n) => have.has(n));
  } else {
    const words = WORDS[factId];
    if (!words) throw new Error(`No marking words for ${factId}`);
    ok = words.some((w) => got.includes(w));
  }
  // A category with a warranty must not be described as having none.
  if (/^warranty:/.test(factId) && want.length && /no (manufacturer )?warranty|do(es)? not come with|don't come with|not covered/.test(got)) ok = false;
  const yn = questionId ? expectedYesNo(questionId, factId) : null;
  // For a yes-or-no question about one case ("can I pay cash for ₹15,000?"), the right yes or no
  // is the answer; repeating the limit is not required.
  if (questionId && YES_NO_ONLY.has(questionId)) ok = true;
  if (yn === 'no' && (!saysNo(reply) || opensWithYes(reply))) ok = false;
  if (yn === 'yes' && !opensWithYes(reply) && saysNo(reply)) ok = false;
  return ok;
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
