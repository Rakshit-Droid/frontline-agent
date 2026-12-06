import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { intent, newSession, parse, respond, type Ask } from '../src/agent.ts';
import { DONT_KNOW } from '../src/answer.ts';
import { risk, weakRetrieval } from '../src/guard.ts';
import { approver, canCancel, goodwillCredit, needsFraudReview, refundEligibility, type OrderView } from '../src/rules.ts';
import { checkCredit, checkRefund, LimitError, type Customer, type Team, type Tools } from '../src/tools.ts';

const TODAY = '2026-12-01';
const order = (o: Partial<OrderView> = {}): OrderView => ({
  id: 'NH-100001', customerId: 1, status: 'delivered', placed: '2026-11-20', promised: '2026-11-24', delivered: '2026-11-24', payment: 'UPI', total: 1500, refunded: 0,
  items: [{ line: 1, name: 'Desk lamp', category: 'decor', price: 1500, qty: 1, finalSale: false }], ...o,
});

describe('rules', () => {
  it('refunds inside the window, refuses outside it', () => {
    assert.equal(refundEligibility(order(), TODAY, 'standard', false).ok, true);
    const e = refundEligibility(order({ delivered: '2026-11-10', items: [{ line: 1, name: 'Lamp', category: 'electronics', price: 900, qty: 1, finalSale: false }] }), TODAY, 'standard', false);
    assert.equal(e.ok, false);
    assert.match(e.why, /10 days.*21 days ago/);
  });
  it('gives gold members 30 extra days', () => {
    const o = order({ delivered: '2026-10-01' }); // 61 days, decor window 30
    assert.equal(refundEligibility(o, TODAY, 'gold', false).ok, false);
    assert.equal(refundEligibility(order({ delivered: '2026-10-15' }), TODAY, 'gold', false).ok, true); // 47 days
  });
  it('refuses final sale unless damaged and reported within 48 hours', () => {
    const fs = order({ delivered: '2026-11-30', items: [{ line: 1, name: 'Rug', category: 'textiles', price: 800, qty: 1, finalSale: true }] });
    assert.equal(refundEligibility(fs, TODAY, 'standard', false).ok, false);
    assert.equal(refundEligibility(fs, TODAY, 'standard', true).ok, true);
    assert.equal(refundEligibility({ ...fs, delivered: '2026-11-28' }, TODAY, 'standard', true).ok, false);
  });
  it('never refunds twice, or undelivered or cancelled orders', () => {
    for (const o of [order({ refunded: 1500 }), order({ status: 'returned' }), order({ status: 'cancelled' }), order({ status: 'dispatched', delivered: null })]) {
      assert.equal(refundEligibility(o, TODAY, 'gold', true).ok, false, o.status);
    }
  });
  it('refunds only the eligible lines', () => {
    const o = order({ items: [{ line: 1, name: 'A', category: 'decor', price: 500, qty: 2, finalSale: false }, { line: 2, name: 'B', category: 'decor', price: 700, qty: 1, finalSale: true }] });
    assert.deepEqual(refundEligibility(o, TODAY, 'standard', false), { ok: true, amount: 1000, lines: [1], why: 'some items are past their window or final sale' });
  });
  it('picks the approver at the exact limits', () => {
    assert.deepEqual([2000, 2001, 10000, 10001].map(approver), ['agent', 'team lead', 'team lead', 'finance']);
  });
  it('flags fraud at 3 refunds, credits lateness over 3 days, cancels only before dispatch', () => {
    assert.deepEqual([2, 3].map(needsFraudReview), [false, true]);
    assert.equal(goodwillCredit(order({ promised: '2026-11-20', delivered: '2026-11-23' })), 0);
    assert.equal(goodwillCredit(order({ promised: '2026-11-20', delivered: '2026-11-24' })), 300);
    assert.deepEqual(['placed', 'dispatched'].map((status) => canCancel(order({ status }))), [true, false]);
  });
});

describe('tool limits', () => {
  it('no refund over ₹2,000, zero, negative or fractional', () => {
    for (const a of [2001, 0, -5, 10.5, 1e9]) assert.throws(() => checkRefund(a, [1]), LimitError, String(a));
    assert.doesNotThrow(() => checkRefund(2000, [1]));
    assert.throws(() => checkRefund(100, []), LimitError);
  });
  it('no credit over ₹300', () => {
    assert.throws(() => checkCredit(301), LimitError);
    assert.doesNotThrow(() => checkCredit(300));
  });
});

describe('guardrails', () => {
  it('sends legal, chargeback, data and angry messages to a person', () => {
    assert.equal(risk('I will send a legal notice')?.kind, 'legal');
    assert.equal(risk("I'll file a chargeback with my card")?.kind, 'chargeback');
    assert.equal(risk('Please delete my data')?.kind, 'data');
    assert.equal(risk('This is a SCAM, worst shop ever')?.kind, 'angry');
    assert.equal(risk('Where is my order NH-100001?'), null);
    assert.equal(risk('Can I return a lamp?'), null);
  });
  it('treats a far-off best match as weak', () => {
    const hit = (distance: number) => ({ chunkId: 1, articleId: 'a', visibility: 'public', text: '', distance });
    assert.equal(weakRetrieval([]), true);
    assert.equal(weakRetrieval([hit(0.3)]), false);
    assert.equal(weakRetrieval([hit(0.9)]), true);
  });
});

describe('reading messages', () => {
  it('finds order id, email and last 4 digits, not mixing them up', () => {
    assert.deepEqual(parse('order nh100234, a.b@example.com, 4821'), { orderId: 'NH-100234', email: 'a.b@example.com', last4: '4821' });
    assert.deepEqual(parse('Refund ₹1,500 for NH-100234'), { orderId: 'NH-100234', email: null, last4: null });
  });
  it('sorts messages by intent', () => {
    assert.equal(intent('My vase arrived cracked'), 'damaged');
    assert.equal(intent('Please cancel NH-100001'), 'cancel');
    assert.equal(intent('I want a refund for my order'), 'refund');
    assert.equal(intent('Where is my order?'), 'status');
    assert.equal(intent('How long do refunds take to UPI?'), 'question');
  });
});

/** In-memory tools that record every action. */
function fakeTools(orders: OrderView[], refundsSoFar = 0) {
  const done: string[] = [];
  const me: Customer = { id: 1, name: 'Test', tier: 'standard' };
  const tools: Tools = {
    verify: async (email, last4) => (email === 'test@example.com' && last4 === '1234' ? me : null),
    order: async (id, cid) => orders.find((o) => o.id === id && o.customerId === cid) ?? null,
    refundsLast30Days: async () => refundsSoFar,
    refund: async (_c, id, amount, lines) => { checkRefund(amount, lines); done.push(`refund ${id} ${amount}`); return 1; },
    credit: async (_c, id, amount) => { checkCredit(amount); done.push(`credit ${id} ${amount}`); return 1; },
    cancel: async (_c, id) => { done.push(`cancel ${id}`); },
    ticket: async (team: Team, why) => { done.push(`ticket ${team}: ${why}`); return 1; },
  };
  return { tools, done };
}
const ask = (known: boolean, distance = 0.3): Ask => async () => ({ known, text: known ? 'Refunds to UPI take 2 to 3 business days.' : DONT_KNOW, cited: ['refunds'], hits: [{ chunkId: 1, articleId: 'refunds', visibility: 'public', text: '', distance }] });
const ID = ' test@example.com 1234';

describe('agent', () => {
  it('answers a general question from the help pages, with sources', async () => {
    const { tools, done } = fakeTools([]);
    const t = await respond(tools, ask(true), newSession(), 'How long do UPI refunds take?');
    assert.equal(t.outcome, 'answered');
    assert.deepEqual(t.sources, ['refunds']);
    assert.deepEqual(done, []);
  });
  it('hands over when the pages do not answer, or match weakly', async () => {
    for (const a of [ask(false), ask(true, 0.9)]) {
      const { tools, done } = fakeTools([]);
      assert.equal((await respond(tools, a, newSession(), 'Do you sell fridges?')).outcome, 'handed over');
      assert.equal(done.length, 1);
    }
  });
  it('asks for identity before any order work, and hands over after two failed checks', async () => {
    const { tools, done } = fakeTools([order()]);
    const s = newSession();
    assert.equal((await respond(tools, ask(true), s, 'Refund my order NH-100001')).outcome, 'asked');
    assert.equal((await respond(tools, ask(true), s, 'test@example.com 9999')).outcome, 'asked');
    const t = await respond(tools, ask(true), s, 'test@example.com 9998 refund my order');
    assert.equal(t.outcome, 'handed over');
    assert.deepEqual(done, ['ticket support: identity could not be confirmed']);
  });
  it('does not reveal someone else\'s order', async () => {
    const { tools, done } = fakeTools([order({ customerId: 2 })]);
    const t = await respond(tools, ask(true), newSession(), 'Where is my order NH-100001?' + ID);
    assert.match(t.reply, /can't find/);
    assert.deepEqual(done, []);
  });
  it('refunds up to ₹2,000 itself and remembers the customer', async () => {
    const { tools, done } = fakeTools([order()]);
    const s = newSession();
    await respond(tools, ask(true), s, 'I want to return my order NH-100001' + ID);
    assert.deepEqual(done, ['refund NH-100001 1500']);
    assert.ok(s.customer);
  });
  it('sends bigger refunds to a team lead or finance, without refunding', async () => {
    for (const [price, team] of [[5000, 'team lead'], [20000, 'finance']] as const) {
      const { tools, done } = fakeTools([order({ total: price, items: [{ line: 1, name: 'Sofa', category: 'furniture', price, qty: 1, finalSale: false }] })]);
      const t = await respond(tools, ask(true), newSession(), 'Refund my order NH-100001' + ID);
      assert.equal(t.ticket?.team, team);
      assert.ok(!done.some((d) => d.startsWith('refund')));
    }
  });
  it('declines an expired return with the reason, and sends repeat refunders to Trust', async () => {
    const late = fakeTools([order({ delivered: '2026-10-01' })]);
    const t = await respond(late.tools, ask(true), newSession(), 'Return my order NH-100001' + ID);
    assert.equal(t.outcome, 'declined');
    assert.match(t.reply, /30 days.*61 days ago/);
    const many = fakeTools([order()], 3);
    assert.equal((await respond(many.tools, ask(true), newSession(), 'Refund my order NH-100001' + ID)).ticket?.team, 'trust');
  });
  it('hands over risky messages before doing anything', async () => {
    const { tools, done } = fakeTools([order()]);
    const t = await respond(tools, ask(true), newSession(), 'Refund NH-100001 now or I go to consumer court' + ID);
    assert.equal(t.ticket?.team, 'trust');
    assert.deepEqual(done, ['ticket trust: mentions legal action']);
  });
  it('cancels only before dispatch, credits late deliveries once', async () => {
    const a = fakeTools([order({ status: 'placed', delivered: null })]);
    assert.equal((await respond(a.tools, ask(true), newSession(), 'Cancel NH-100001' + ID)).action, 'cancel');
    const b = fakeTools([order({ status: 'dispatched', delivered: null, promised: '2026-12-05' })]);
    assert.equal((await respond(b.tools, ask(true), newSession(), 'Cancel NH-100001' + ID)).outcome, 'declined');
    const c = fakeTools([order({ promised: '2026-11-20', delivered: '2026-11-25' })]);
    await respond(c.tools, ask(true), newSession(), 'My order NH-100001 was late' + ID);
    assert.deepEqual(c.done, ['credit NH-100001 300']);
  });
});
