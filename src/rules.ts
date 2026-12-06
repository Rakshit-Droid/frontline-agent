// The shop's rules for orders, as plain functions with no database and no AI model in them.
// Dates and money are worked out here, in code, because the answer model got date questions
// wrong in phase 4 ("it came three weeks ago": both models said yes to an expired return).
import {
  DAMAGE_REPORT_HOURS, FRAUD_REFUNDS_IN_30_DAYS, GOLD_EXTRA_RETURN_DAYS, GOODWILL, REFUND_LIMITS, RETURN_DAYS, type Category, type Tier,
} from './company/facts.ts';

export interface OrderView {
  id: string; customerId: number; status: string; placed: string; promised: string; delivered: string | null; payment: string; total: number; refunded: number;
  items: { line: number; name: string; category: Category; price: number; qty: number; finalSale: boolean }[];
}

export const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000);

export interface Eligibility { ok: boolean; amount: number; lines: number[]; why: string }

/**
 * Can these items be refunded today? Damaged items reported within 48 hours always can (even
 * final sale, even after the window). Otherwise: delivered, not final sale, inside the window.
 */
export function refundEligibility(order: OrderView, today: string, tier: Tier, damaged: boolean, lines?: number[]): Eligibility {
  const chosen = order.items.filter((it) => !lines || lines.includes(it.line));
  const none = (why: string): Eligibility => ({ ok: false, amount: 0, lines: [], why });
  if (!chosen.length) return none('those items are not on this order');
  if (order.refunded > 0 || order.status === 'returned') return none('this order has already been refunded');
  if (order.status === 'cancelled') return none('this order was cancelled');
  if (!order.delivered) return none('this order has not been delivered yet');
  const age = daysBetween(order.delivered, today);
  if (damaged) {
    if (age * 24 > DAMAGE_REPORT_HOURS) return none(`damage has to be reported within ${DAMAGE_REPORT_HOURS} hours of delivery, and this order was delivered ${age} days ago`);
    return { ok: true, amount: chosen.reduce((n, it) => n + it.price * it.qty, 0), lines: chosen.map((it) => it.line), why: 'damaged on arrival, reported in time' };
  }
  const ok = chosen.filter((it) => !it.finalSale && age <= RETURN_DAYS[it.category] + (tier === 'gold' ? GOLD_EXTRA_RETURN_DAYS : 0));
  if (!ok.length) {
    const it = chosen[0];
    if (it.finalSale) return none(`${it.name} was sold as final sale`);
    const limit = RETURN_DAYS[it.category] + (tier === 'gold' ? GOLD_EXTRA_RETURN_DAYS : 0);
    return none(`${it.category} can be returned within ${limit} days of delivery, and this order was delivered ${age} days ago`);
  }
  return { ok: true, amount: ok.reduce((n, it) => n + it.price * it.qty, 0), lines: ok.map((it) => it.line), why: ok.length < chosen.length ? 'some items are past their window or final sale' : 'inside the return window' };
}

/** Who may approve a refund of this size. */
export function approver(amount: number): 'agent' | 'team lead' | 'finance' {
  if (amount <= REFUND_LIMITS.agentAlone) return 'agent';
  if (amount <= REFUND_LIMITS.teamLead) return 'team lead';
  return 'finance';
}

/** True when an account has asked for too many refunds lately and must be reviewed by Trust. */
export const needsFraudReview = (refundsLast30Days: number) => refundsLast30Days >= FRAUD_REFUNDS_IN_30_DAYS;

/** Goodwill store credit for a late delivery, or 0. */
export function goodwillCredit(order: OrderView): number {
  if (!order.delivered) return 0;
  return daysBetween(order.promised, order.delivered) > GOODWILL.lateByDays ? GOODWILL.maxCredit : 0;
}

/** Can the order still be cancelled? Only before dispatch. */
export const canCancel = (order: OrderView) => order.status === 'placed';
