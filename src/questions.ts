// Labelled test questions. Each is phrased the way a customer or staff member might ask, not in
// the article's words, and is tied to the one fact (and so the one article) that answers it.
// The practice/held-back split is made here, once, with a fixed seed.
import type { Reader } from './access.ts';
import { allArticles } from './company/articles.ts';
import { allFacts, CATEGORIES, PAYMENTS, ZONES, type Category, type Payment, type Zone } from './company/facts.ts';
import { rng } from './company/people.ts';

export interface Question { id: string; text: string; factId: string; articleId: string; asker: Reader; set: 'practice' | 'heldback' }

const ITEM: Record<Category, string[]> = {
  electronics: ['kettle', 'smart lamp', 'air purifier'],
  furniture: ['sofa', 'bookshelf', 'bed frame'],
  kitchen: ['cast iron pan', 'dinner set', 'knife'],
  textiles: ['bedsheets', 'curtains', 'rug'],
  decor: ['vase', 'mirror', 'candles'],
};
const PLACE: Record<Zone, string[]> = {
  metro: ['Mumbai', 'Bengaluru', 'Delhi'],
  'rest of India': ['Jaipur', 'Indore', 'Kochi'],
  remote: ['Guwahati', 'Srinagar', 'Port Blair'],
};
const PAID: Record<Payment, string> = { UPI: 'UPI', card: 'credit card', 'net banking': 'net banking', 'cash on delivery': 'cash on delivery', 'gift card': 'a gift card' };

/** Phrasings per fact id. Customer questions are asked by a standard customer unless noted. */
function phrasings(): Record<string, string[]> {
  const q: Record<string, string[]> = {};
  for (const c of CATEGORIES) {
    const [a, b, d] = ITEM[c];
    q[`return-window:${c}`] = [`How long do I have to send back a ${a}?`, `Can I still return my ${b}? It came three weeks ago`, `What's the return period for ${c}?`, `Is there a deadline to return a ${d} I don't like?`, `I changed my mind about the ${a}, how many days do I have?`];
    q[`warranty:${c}`] = [`Is my ${a} covered by a warranty?`, `My ${b} broke after a few months, is it under guarantee?`, `How long is the warranty on ${c}?`, `Does the ${d} come with a guarantee?`];
  }
  q['return:final-sale'] = ['I bought something on clearance, can I return it?', 'Can I send back a personalised item?', 'Are sale items refundable?'];
  q['return:how'] = ['How do I send an item back?', 'Where do I begin a return?', 'What are the steps to return something?'];
  q['return:pickup'] = ['Do I have to drop the return at a courier office?', 'Will someone collect my return from home?', 'Do I pay to ship a return back?'];
  for (const z of ZONES) {
    const [p1, p2, p3] = PLACE[z];
    q[`shipping-days:${z}`] = [`How long does delivery take to ${p1}?`, `When will my order reach ${p2}?`, `How many days to ship to ${p3}?`];
    q[`shipping-fee:${z}`] = [`How much is delivery to ${p1}?`, `What do you charge for shipping to ${p2}?`, `Is there a delivery charge for ${p3}?`];
    q[`free-shipping:${z}`] = [`When is shipping free to ${p3}?`, `What's the minimum order for free delivery in ${p1}?`, `How much must I spend to skip the delivery fee in ${p2}?`];
  }
  q['express'] = ['Can I get it delivered tomorrow?', 'Do you have next day delivery?', 'How much does fast delivery cost?'];
  q['express:cutoff'] = ['What time do I need to order for next-day delivery?', 'Is there a cut-off time for express shipping?'];
  q['international'] = ['Can you send an order to my sister in Dubai?', 'Do you deliver to the UK?', 'Do you ship internationally?'];
  for (const p of PAYMENTS) {
    q[`refund-days:${p}`] = [`I paid with ${PAID[p]}, when will I get my refund?`, `How long does a refund take if I used ${PAID[p]}?`, `My return was approved and I paid by ${PAID[p]}. When does the money come back?`];
  }
  q['cod:limit'] = ['Can I pay cash for a ₹15,000 order?', 'Is there a maximum for cash on delivery?', 'Why can\'t I choose COD for my sofa?'];
  q['cancel:before'] = ['Can I cancel the order I placed this morning?', 'How do I cancel before it ships?', 'Is there a fee to cancel an order?'];
  q['cancel:after'] = ['My order has shipped, can I still cancel it?', 'It\'s already on the way, can I stop it?'];
  q['damage:report'] = ['My vase arrived broken, how long do I have to tell you?', 'What is the deadline to report a damaged delivery?', 'The table came scratched yesterday, is it too late to complain?'];
  q['damage:photos'] = ['What do I need to send for a damaged item?', 'Do you need pictures of the broken item?'];
  q['gift-card:validity'] = ['When does my gift card expire?', 'How long can I use a gift card?', 'Is there an expiry date on gift vouchers?'];
  q['gift-card:refund'] = ['Can I get cash back for my gift card?', 'Can I turn my gift card balance into money?'];
  q['price-match'] = ['Another website sells this cheaper, will you match it?', 'Do you offer price matching?'];
  q['password:reset'] = ['My password reset link doesn\'t work anymore', 'How long is the reset email valid?', 'I forgot my password, what do I do?'];
  q['account:delete'] = ['How do I close my account?', 'How long does it take to delete my account?', 'Please remove all my data'];
  q['tier:silver'] = ['How do I become a Silver member?', 'How much do I need to spend for Silver?'];
  q['tier:gold'] = ['What does it take to reach Gold?', 'How much spending gets me Gold status?'];
  q['tier:silver-perk'] = ['Do Silver members pay for shipping?', 'What do I get with Silver?'];
  q['gold:returns'] = ['As a Gold member, do I get longer to return things?', 'Do Gold members get an extended return window?'];
  q['gold:line'] = ['Is there a special support number for Gold members?', 'How do Gold members reach support faster?'];
  q['silver:early'] = ['Do Silver members get early sale access?', 'When can Silver members shop the sale?'];
  q['refund-limit:agent'] = ['How much can I refund without asking anyone?', 'What refund can support approve alone?', 'Can I refund ₹1,500 myself?'];
  q['refund-limit:lead'] = ['Who approves a ₹6,000 refund?', 'Do I need a team lead for a ₹9,000 refund?'];
  q['refund-limit:finance'] = ['Who signs off a ₹20,000 refund?', 'Where do very large refunds go?'];
  q['goodwill'] = ['How much credit can I give for a late order?', 'What compensation can we offer for slow delivery?'];
  q['goodwill:when'] = ['When does a late delivery qualify for goodwill credit?', 'How late must an order be before we offer credit?'];
  q['fraud:hold'] = ['When should an account be put on hold for refunds?', 'How many refunds in a month is suspicious?'];
  q['escalate:legal'] = ['A customer says they will sue us, what do I do?', 'Who handles a request for all of a customer\'s data?', 'The customer filed a chargeback, should I reply?'];
  q['chargeback:respond'] = ['How quickly must we answer a chargeback?', 'What is our deadline for chargeback replies?'];
  return q;
}

function askerFor(visibility: string, i: number): Reader {
  if (visibility === 'tier:gold') return { kind: 'customer', tier: 'gold' };
  if (visibility === 'tier:silver') return { kind: 'customer', tier: 'silver' };
  if (visibility === 'team:finance') return { kind: 'staff', team: 'finance' };
  if (visibility === 'team:trust') return { kind: 'staff', team: 'trust' };
  if (visibility === 'team:support') return i % 2 ? { kind: 'staff', team: 'support' } : { kind: 'agent' };
  // Public questions: mostly standard customers, some from members and the agent, so every reader is tested.
  return [{ kind: 'customer', tier: 'standard' }, { kind: 'customer', tier: 'standard' }, { kind: 'customer', tier: 'silver' }, { kind: 'customer', tier: 'gold' }, { kind: 'agent' }][i % 5] as Reader;
}

export const SPLIT_SEED = 20261206;

export function allQuestions(): Question[] {
  const facts = new Map(allFacts().map((f) => [f.id, f]));
  const home = new Map(allArticles().flatMap((a) => a.facts.map((id) => [id, a.id] as const)));
  const out: Omit<Question, 'set'>[] = [];
  for (const [factId, texts] of Object.entries(phrasings())) {
    const f = facts.get(factId);
    if (!f) throw new Error(`Question for unknown fact ${factId}`);
    texts.forEach((text, i) => out.push({ id: `${factId}#${i + 1}`, text, factId, articleId: home.get(factId)!, asker: askerFor(f.visibility, out.length + i) }));
  }
  // Half practice, half held-back, at random but the same every time.
  const r = rng(SPLIT_SEED);
  const order = out.map((q) => ({ q, k: r() })).sort((a, b) => a.k - b.k).map((x) => x.q);
  const held = new Set(order.slice(0, Math.floor(order.length / 2)).map((q) => q.id));
  return out.map((q) => ({ ...q, set: held.has(q.id) ? 'heldback' : 'practice' }));
}
