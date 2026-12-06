// Phase 1: loads the made-up shop into the database: its documents, customers and orders.
// Runs from scratch each time (drops and recreates these tables), since the data is generated.
import { allArticles } from '../src/company/articles.ts';
import { allFacts } from '../src/company/facts.ts';
import { makeCustomers, makeOrders } from '../src/company/people.ts';
import { connect } from '../src/db.ts';

const articles = allArticles();
const facts = allFacts();
const customers = makeCustomers();
const orders = makeOrders(customers);

const db = await connect();
await db.query('BEGIN');
await db.query('DROP TABLE IF EXISTS order_items, orders, customers, facts, articles CASCADE');
await db.query(`
  CREATE TABLE articles (id text PRIMARY KEY, title text NOT NULL, visibility text NOT NULL, body text NOT NULL, updated_at timestamptz NOT NULL DEFAULT now());
  CREATE TABLE facts (id text PRIMARY KEY, answer text NOT NULL, visibility text NOT NULL, article_id text NOT NULL REFERENCES articles);
  CREATE TABLE customers (id int PRIMARY KEY, name text NOT NULL, email text NOT NULL UNIQUE, phone_last4 text NOT NULL, tier text NOT NULL, zone text NOT NULL, city text NOT NULL);
  CREATE TABLE orders (id text PRIMARY KEY, customer_id int NOT NULL REFERENCES customers, placed date NOT NULL, promised date NOT NULL, delivered date,
    status text NOT NULL, payment text NOT NULL, total int NOT NULL, refunded int NOT NULL DEFAULT 0);
  CREATE TABLE order_items (order_id text NOT NULL REFERENCES orders, line int NOT NULL, sku text NOT NULL, name text NOT NULL, category text NOT NULL,
    price int NOT NULL, qty int NOT NULL, final_sale boolean NOT NULL, PRIMARY KEY (order_id, line));
`);
for (const a of articles) await db.query('INSERT INTO articles (id, title, visibility, body) VALUES ($1, $2, $3, $4)', [a.id, a.title, a.visibility, a.body]);
for (const f of facts) {
  const home = articles.find((a) => a.facts.includes(f.id))!;
  await db.query('INSERT INTO facts VALUES ($1, $2, $3, $4)', [f.id, f.answer, f.visibility, home.id]);
}
for (const c of customers) await db.query('INSERT INTO customers VALUES ($1, $2, $3, $4, $5, $6, $7)', [c.id, c.name, c.email, c.phoneLast4, c.tier, c.zone, c.city]);
for (const o of orders) {
  await db.query('INSERT INTO orders VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)', [o.id, o.customerId, o.placed, o.promised, o.delivered, o.status, o.payment, o.total, o.refunded]);
  for (const [i, it] of o.items.entries()) {
    await db.query('INSERT INTO order_items VALUES ($1, $2, $3, $4, $5, $6, $7, $8)', [o.id, i + 1, it.sku, it.name, it.category, it.price, it.qty, it.finalSale]);
  }
}
await db.query('COMMIT');

const { rows } = await db.query(`
  SELECT (SELECT count(*) FROM articles)::int AS articles, (SELECT count(*) FROM facts)::int AS facts,
         (SELECT count(*) FROM customers)::int AS customers, (SELECT count(*) FROM orders)::int AS orders,
         (SELECT count(*) FROM order_items)::int AS items`);
const { rows: vis } = await db.query('SELECT visibility, count(*)::int AS n FROM articles GROUP BY 1 ORDER BY 2 DESC');
const { rows: st } = await db.query('SELECT status, count(*)::int AS n FROM orders GROUP BY 1 ORDER BY 2 DESC');
const { rows: [late] } = await db.query('SELECT count(*)::int AS n FROM orders WHERE delivered > promised');
await db.end();
console.log(rows[0]);
console.log('Articles by audience:', Object.fromEntries(vis.map((r) => [r.visibility, r.n])));
console.log('Orders by status:', Object.fromEntries(st.map((r) => [r.status, r.n])), `late deliveries: ${late.n}`);
