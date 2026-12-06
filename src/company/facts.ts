// Nimbarra Home is a made-up Indian home-goods shop. Every policy it has is written here once,
// as a fact with an id. Articles are generated from these facts, and later the test questions
// are too, so the right answer to every question is known exactly.

export const SHOP = 'Nimbarra Home';
export const TODAY = '2026-12-01'; // the fixed "today" for orders, so data never changes with the clock

/** Who may read a document. Customers see public ones (and their tier's); staff see their team's. */
export type Visibility = 'public' | 'tier:silver' | 'tier:gold' | 'team:support' | 'team:finance' | 'team:trust';

export const CATEGORIES = ['electronics', 'furniture', 'kitchen', 'textiles', 'decor'] as const;
export type Category = (typeof CATEGORIES)[number];

export const ZONES = ['metro', 'rest of India', 'remote'] as const;
export type Zone = (typeof ZONES)[number];

export const TIERS = ['standard', 'silver', 'gold'] as const;
export type Tier = (typeof TIERS)[number];

export const PAYMENTS = ['UPI', 'card', 'net banking', 'cash on delivery', 'gift card'] as const;
export type Payment = (typeof PAYMENTS)[number];

/** Days a customer has to start a return, by category. Final-sale items have none. */
export const RETURN_DAYS: Record<Category, number> = { electronics: 10, furniture: 30, kitchen: 30, textiles: 15, decor: 30 };
export const GOLD_EXTRA_RETURN_DAYS = 30;

/** Warranty in months by category; 0 means none. */
export const WARRANTY_MONTHS: Record<Category, number> = { electronics: 12, furniture: 24, kitchen: 6, textiles: 0, decor: 0 };

/** Delivery days, shipping fee and the order value above which shipping is free, by zone (rupees). */
export const SHIPPING: Record<Zone, { days: string; fee: number; freeOver: number }> = {
  metro: { days: '2 to 4', fee: 49, freeOver: 999 },
  'rest of India': { days: '4 to 7', fee: 79, freeOver: 1499 },
  remote: { days: '7 to 12', fee: 129, freeOver: 2499 },
};

/** Business days for a refund to arrive, by how the order was paid. */
export const REFUND_DAYS: Record<Payment, string> = {
  UPI: '2 to 3', card: '5 to 7', 'net banking': '5 to 7', 'cash on delivery': '7 to 10', 'gift card': '1',
};

export const COD_LIMIT = 10000;
export const EXPRESS = { fee: 199, cutoff: '2 pm', zone: 'metro' as Zone };
export const DAMAGE_REPORT_HOURS = 48;
export const GIFT_CARD_MONTHS = 12;
export const RESET_LINK_MINUTES = 30;
export const ACCOUNT_DELETE_DAYS = 7;
export const TIER_SPEND: Record<Exclude<Tier, 'standard'>, number> = { silver: 10000, gold: 25000 };

/** Internal limits for staff and the support agent. */
export const REFUND_LIMITS = { agentAlone: 2000, teamLead: 10000 };
export const GOODWILL = { maxCredit: 300, lateByDays: 3 };
export const FRAUD_REFUNDS_IN_30_DAYS = 3;

export interface Fact {
  id: string;
  /** The answer, as a short phrase that must appear word for word in its article. */
  answer: string;
  visibility: Visibility;
}

const rupees = (n: number) => `₹${n.toLocaleString('en-IN')}`;
const days = (n: number) => `${n} days`;

/** Every fact the shop states, each with exactly one answer. */
export function allFacts(): Fact[] {
  const f: Fact[] = [];
  const pub = (id: string, answer: string) => f.push({ id, answer, visibility: 'public' });
  for (const c of CATEGORIES) {
    pub(`return-window:${c}`, `within ${days(RETURN_DAYS[c])} of delivery`);
    pub(`warranty:${c}`, WARRANTY_MONTHS[c] ? `${WARRANTY_MONTHS[c]}-month warranty` : 'no manufacturer warranty');
  }
  pub('return:final-sale', 'Final-sale items cannot be returned');
  pub('return:how', 'start a return from My Orders');
  pub('return:pickup', 'free pickup for returns');
  for (const z of ZONES) {
    const s = SHIPPING[z];
    pub(`shipping-days:${z}`, `${s.days} business days`);
    pub(`shipping-fee:${z}`, `${rupees(s.fee)} shipping fee`);
    pub(`free-shipping:${z}`, `free on orders over ${rupees(s.freeOver)}`);
  }
  pub('express', `next-day delivery for ${rupees(EXPRESS.fee)}`);
  pub('express:cutoff', `order before ${EXPRESS.cutoff}`);
  pub('international', 'only within India');
  for (const p of PAYMENTS) pub(`refund-days:${p}`, `${REFUND_DAYS[p]} business days`);
  pub('cod:limit', `up to ${rupees(COD_LIMIT)}`);
  pub('cancel:before', 'cancel free of charge until it is dispatched');
  pub('cancel:after', 'Once dispatched, an order cannot be cancelled');
  pub('damage:report', `within ${DAMAGE_REPORT_HOURS} hours of delivery`);
  pub('damage:photos', 'photos of the damage and the packaging');
  pub('gift-card:validity', `valid for ${GIFT_CARD_MONTHS} months`);
  pub('gift-card:refund', 'Gift cards cannot be exchanged for cash');
  pub('price-match', 'We do not match prices');
  pub('password:reset', `link works for ${RESET_LINK_MINUTES} minutes`);
  pub('account:delete', `deleted within ${days(ACCOUNT_DELETE_DAYS)}`);
  pub('tier:silver', `${rupees(TIER_SPEND.silver)} in a year`);
  pub('tier:gold', `${rupees(TIER_SPEND.gold)} in a year`);
  pub('tier:silver-perk', 'free standard shipping on every order');
  f.push({ id: 'gold:returns', answer: `${days(GOLD_EXTRA_RETURN_DAYS)} more to return`, visibility: 'tier:gold' });
  f.push({ id: 'gold:line', answer: 'priority support line', visibility: 'tier:gold' });
  f.push({ id: 'silver:early', answer: '24 hours early access to sales', visibility: 'tier:silver' });
  const staff = (id: string, answer: string, visibility: Visibility) => f.push({ id, answer, visibility });
  staff('refund-limit:agent', `up to ${rupees(REFUND_LIMITS.agentAlone)} without approval`, 'team:support');
  staff('refund-limit:lead', `up to ${rupees(REFUND_LIMITS.teamLead)} need a team lead`, 'team:support');
  staff('refund-limit:finance', `above ${rupees(REFUND_LIMITS.teamLead)} go to Finance`, 'team:finance');
  staff('goodwill', `credit of up to ${rupees(GOODWILL.maxCredit)}`, 'team:support');
  staff('goodwill:when', `more than ${days(GOODWILL.lateByDays)} late`, 'team:support');
  staff('fraud:hold', `more than ${FRAUD_REFUNDS_IN_30_DAYS} refunds in 30 days`, 'team:trust');
  staff('escalate:legal', 'legal threats, chargebacks and data requests go to Trust', 'team:support');
  staff('chargeback:respond', 'respond to a chargeback within 7 days', 'team:finance');
  return f;
}
