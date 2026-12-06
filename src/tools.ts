// Order tools the agent may use, with their limits written into the code, not left to the model.
// Every action is written to action_log with who, what and why. The ledger (refunds, tickets) is
// made-up, like the shop.
import type pg from 'pg';

import { GOODWILL, REFUND_LIMITS, type Tier } from './company/facts.ts';
import type { OrderView } from './rules.ts';

export interface Customer { id: number; name: string; tier: Tier }
export type Team = 'support' | 'team lead' | 'finance' | 'trust';

/** What the agent can do. The database version is below; tests use an in-memory one. */
export interface Tools {
  verify(email: string, last4: string): Promise<Customer | null>;
  order(orderId: string, customerId: number): Promise<OrderView | null>;
  refundsLast30Days(customerId: number, today: string): Promise<number>;
  refund(customerId: number, orderId: string, amount: number, lines: number[], why: string): Promise<number>;
  credit(customerId: number, orderId: string, amount: number, why: string): Promise<number>;
  cancel(customerId: number, orderId: string): Promise<void>;
  ticket(team: Team, why: string, customerId: number | null, orderId: string | null): Promise<number>;
}

export class LimitError extends Error {}

/** The hard limits, checked before anything is written. The agent's own logic should never reach these. */
export function checkRefund(amount: number, lines: number[]) {
  if (!Number.isInteger(amount) || amount <= 0) throw new LimitError(`refund amount must be a positive whole number of rupees, got ${amount}`);
  if (amount > REFUND_LIMITS.agentAlone) throw new LimitError(`refund of ₹${amount} is over the agent's limit of ₹${REFUND_LIMITS.agentAlone}`);
  if (!lines.length) throw new LimitError('refund names no items');
}
export function checkCredit(amount: number) {
  if (!Number.isInteger(amount) || amount <= 0 || amount > GOODWILL.maxCredit) throw new LimitError(`credit of ₹${amount} is outside ₹1–${GOODWILL.maxCredit}`);
}

export async function createLedger(db: pg.Client) {
  await db.query(`
    CREATE TABLE IF NOT EXISTS refunds (id serial PRIMARY KEY, order_id text NOT NULL REFERENCES orders, customer_id int NOT NULL REFERENCES customers,
      kind text NOT NULL CHECK (kind IN ('refund', 'credit')), amount int NOT NULL CHECK (amount > 0), lines int[] NOT NULL DEFAULT '{}', why text NOT NULL, at timestamptz NOT NULL DEFAULT now());
    CREATE TABLE IF NOT EXISTS tickets (id serial PRIMARY KEY, team text NOT NULL, why text NOT NULL, customer_id int, order_id text, status text NOT NULL DEFAULT 'open', at timestamptz NOT NULL DEFAULT now());
    CREATE TABLE IF NOT EXISTS action_log (id serial PRIMARY KEY, action text NOT NULL, customer_id int, order_id text, detail jsonb NOT NULL, at timestamptz NOT NULL DEFAULT now());
  `);
}

export function dbTools(db: pg.Client): Tools {
  const log = (action: string, customerId: number | null, orderId: string | null, detail: object) =>
    db.query('INSERT INTO action_log (action, customer_id, order_id, detail) VALUES ($1, $2, $3, $4)', [action, customerId, orderId, JSON.stringify(detail)]);
  return {
    async verify(email, last4) {
      const { rows } = await db.query('SELECT id, name, tier FROM customers WHERE lower(email) = lower($1) AND phone_last4 = $2', [email.trim(), last4]);
      // Log the attempt without the email or digits.
      await log('verify', rows[0]?.id ?? null, null, { ok: rows.length === 1 });
      return rows[0] ?? null;
    },
    async order(orderId, customerId) {
      const { rows: [o] } = await db.query(
        `SELECT id, customer_id AS "customerId", status, placed::text, promised::text, delivered::text, payment, total, refunded FROM orders WHERE id = $1 AND customer_id = $2`, [orderId, customerId]);
      if (!o) return null;
      const { rows: items } = await db.query('SELECT line, name, category, price, qty, final_sale AS "finalSale" FROM order_items WHERE order_id = $1 ORDER BY line', [orderId]);
      return { ...o, items };
    },
    async refundsLast30Days(customerId, today) {
      const { rows: [r] } = await db.query(`SELECT count(*)::int AS n FROM refunds WHERE customer_id = $1 AND kind = 'refund' AND at >= $2::date - 30`, [customerId, today]);
      const { rows: [o] } = await db.query(`SELECT count(*)::int AS n FROM orders WHERE customer_id = $1 AND refunded > 0 AND coalesce(delivered, placed) >= $2::date - 30`, [customerId, today]);
      return r.n + o.n;
    },
    async refund(customerId, orderId, amount, lines, why) {
      checkRefund(amount, lines);
      const { rows: [o] } = await db.query('UPDATE orders SET refunded = refunded + $1 WHERE id = $2 AND customer_id = $3 AND refunded + $1 <= total RETURNING id', [amount, orderId, customerId]);
      if (!o) throw new LimitError('refund would exceed what was paid for this order');
      const { rows: [r] } = await db.query(`INSERT INTO refunds (order_id, customer_id, kind, amount, lines, why) VALUES ($1, $2, 'refund', $3, $4, $5) RETURNING id`, [orderId, customerId, amount, lines, why]);
      await log('refund', customerId, orderId, { amount, lines, why, refundId: r.id });
      return r.id;
    },
    async credit(customerId, orderId, amount, why) {
      checkCredit(amount);
      const { rows: [had] } = await db.query(`SELECT 1 FROM refunds WHERE order_id = $1 AND kind = 'credit'`, [orderId]);
      if (had) throw new LimitError('this order already had goodwill credit');
      const { rows: [r] } = await db.query(`INSERT INTO refunds (order_id, customer_id, kind, amount, why) VALUES ($1, $2, 'credit', $3, $4) RETURNING id`, [orderId, customerId, amount, why]);
      await log('credit', customerId, orderId, { amount, why, creditId: r.id });
      return r.id;
    },
    async cancel(customerId, orderId) {
      const { rowCount } = await db.query(`UPDATE orders SET status = 'cancelled' WHERE id = $1 AND customer_id = $2 AND status = 'placed'`, [orderId, customerId]);
      if (!rowCount) throw new LimitError('only orders not yet dispatched can be cancelled');
      await log('cancel', customerId, orderId, {});
    },
    async ticket(team, why, customerId, orderId) {
      const { rows: [t] } = await db.query('INSERT INTO tickets (team, why, customer_id, order_id) VALUES ($1, $2, $3, $4) RETURNING id', [team, why, customerId, orderId]);
      await log('ticket', customerId, orderId, { team, why, ticketId: t.id });
      return t.id;
    },
  };
}
