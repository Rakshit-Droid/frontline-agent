import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { allArticles } from '../src/company/articles.ts';
import { allFacts, COD_LIMIT, TODAY } from '../src/company/facts.ts';
import { makeCustomers, makeOrders } from '../src/company/people.ts';

const facts = allFacts();
const articles = allArticles();

describe('facts and articles', () => {
  it('gives every fact exactly one article', () => {
    for (const f of facts) {
      const homes = articles.filter((a) => a.facts.includes(f.id));
      assert.equal(homes.length, 1, `${f.id} is in ${homes.length} articles`);
    }
  });
  it('states each answer word for word in its article', () => {
    for (const f of facts) {
      const home = articles.find((a) => a.facts.includes(f.id))!;
      assert.ok(home.body.includes(f.answer), `${f.id}: "${f.answer}" not in "${home.title}"`);
    }
  });
  it('keeps each fact where only the right people can read it', () => {
    for (const f of facts) assert.equal(articles.find((a) => a.facts.includes(f.id))!.visibility, f.visibility, f.id);
  });
  it('only refers to facts that exist, and has unique ids and fact ids', () => {
    const ids = new Set(facts.map((f) => f.id));
    assert.equal(ids.size, facts.length);
    for (const a of articles) for (const id of a.facts) assert.ok(ids.has(id), `${a.title} names unknown fact ${id}`);
    assert.equal(new Set(articles.map((a) => a.id)).size, articles.length);
  });
  it('mixes in guides with no policy, so search has near misses', () => {
    assert.ok(articles.filter((a) => !a.facts.length).length >= 25);
    assert.ok(articles.length >= 80, `only ${articles.length} articles`);
  });
  it('has documents for every audience', () => {
    for (const v of ['public', 'tier:silver', 'tier:gold', 'team:support', 'team:finance', 'team:trust']) {
      assert.ok(articles.some((a) => a.visibility === v), v);
    }
  });
});

describe('customers and orders', () => {
  const customers = makeCustomers();
  const orders = makeOrders(customers);
  it('is the same every run', () => {
    assert.deepEqual(makeCustomers(), customers);
    assert.deepEqual(makeOrders(makeCustomers()), orders);
  });
  it('uses only example.com emails, so no real person can be contacted', () => {
    for (const c of customers) assert.match(c.email, /@example\.com$/);
  });
  it('follows the shop\'s own rules', () => {
    for (const o of orders) {
      assert.ok(o.placed <= TODAY && (!o.delivered || o.delivered <= TODAY), o.id);
      if (o.payment === 'cash on delivery') assert.ok(o.total <= COD_LIMIT, o.id);
      if (o.delivered) assert.ok(o.status === 'delivered' || o.status === 'returned', o.id);
    }
  });
  it('includes the cases the agent must handle', () => {
    const late = orders.filter((o) => o.delivered && o.delivered > o.promised);
    assert.ok(late.length >= 10, 'late deliveries');
    assert.ok(orders.some((o) => o.items.some((i) => i.finalSale)), 'final-sale items');
    for (const s of ['placed', 'dispatched', 'delivered', 'cancelled', 'returned']) assert.ok(orders.some((o) => o.status === s), s);
    for (const t of ['standard', 'silver', 'gold']) assert.ok(customers.some((c) => c.tier === t), t);
  });
});
