// The support agent: decides what to do with each customer message.
// Order work (status, cancel, refund, late credit) is done by code with fixed reply templates;
// the language model only answers general questions from the knowledge hub. Anything risky,
// unclear or over a limit becomes a ticket for a person, with the reason written down.
import type { Answer } from './answer.ts';
import { TODAY } from './company/facts.ts';
import type { Hit } from './hub.ts';
import { risk, weakRetrieval } from './guard.ts';
import { approver, canCancel, goodwillCredit, needsFraudReview, refundEligibility } from './rules.ts';
import type { Customer, Tools } from './tools.ts';

export type Ask = (customer: Customer | null, question: string) => Promise<Answer & { hits: Hit[] }>;

/** One conversation's memory: who the customer proved to be, and the order being discussed. */
export interface Session { customer: Customer | null; orderId: string | null; failedChecks: number; pending: Intent | null }
export const newSession = (): Session => ({ customer: null, orderId: null, failedChecks: 0, pending: null });

export type Outcome = 'answered' | 'asked' | 'acted' | 'declined' | 'handed over';
export interface Turn { reply: string; outcome: Outcome; action?: string; ticket?: { team: string; why: string }; sources?: string[] }

export type Intent = 'refund' | 'damaged' | 'cancel' | 'status' | 'late' | 'question';

export function intent(message: string): Intent {
  const m = message.toLowerCase();
  if (/\b(damaged|broken|cracked|scratched|dented|arrived broken|defective)\b/.test(m)) return 'damaged';
  if (/\b(cancel)/.test(m)) return 'cancel';
  if (/\b(refund|return|money back)\b/.test(m) && /\b(my|this|order|nh-)/.test(m)) return 'refund';
  if (/\b(late|delayed|still not (here|arrived|delivered))\b/.test(m)) return 'late';
  if (/\b(where is|status|track|when will)\b/.test(m) && /\b(my|order|nh-)/.test(m)) return 'status';
  return 'question';
}

export function parse(message: string) {
  const orderId = /\bNH-?(\d{6})\b/i.exec(message)?.[1];
  const email = /[\w.+-]+@[\w-]+(\.[\w-]+)+/.exec(message)?.[0];
  // Last 4 phone digits: a lone 4-digit number, not part of an order id or an amount.
  const last4 = /(?<![\d,₹-])\b(\d{4})\b(?![\d,])/.exec(message.replace(/\bNH-?\d{6}\b/gi, ''))?.[1];
  return { orderId: orderId ? `NH-${orderId}` : null, email: email ?? null, last4: last4 ?? null };
}

const handOver = (why: string) => `I've passed this to a member of our team (${why}). They will reply by email within one working day.`;

export async function respond(tools: Tools, ask: Ask, s: Session, message: string, today = TODAY): Promise<Turn> {
  const p = parse(message);
  if (p.orderId) s.orderId = p.orderId;
  const custId = () => s.customer?.id ?? null;
  const ticket = async (team: Parameters<Tools['ticket']>[0], why: string): Promise<Turn> => {
    await tools.ticket(team, why, custId(), s.orderId);
    return { reply: handOver(why), outcome: 'handed over', ticket: { team, why } };
  };

  const r = risk(message);
  if (r) return ticket(r.team, r.why);

  let want = intent(message);
  // Without an order number, or "my order", a question about returns or refunds is a general
  // question ("can I still return my bookshelf?"), answered from the help pages.
  if (want !== 'question' && !p.orderId && !s.orderId && !/\bmy order\b/i.test(message)) want = 'question';
  // A reply with only details ("a@b.com 1234") carries on the request we asked them about.
  if (want === 'question' && s.pending && (p.email || p.last4 || p.orderId)) want = s.pending;
  s.pending = want === 'question' ? null : want;
  if (want === 'question') {
    const a = await ask(s.customer, message);
    if (!a.known) return ticket('support', 'the help pages do not answer this');
    if (weakRetrieval(a.hits)) return ticket('support', 'the closest help page is a weak match');
    return { reply: a.text, outcome: 'answered', sources: a.cited };
  }

  // Order work needs a proven identity: email on the account plus the last 4 digits of its phone.
  if (!s.customer) {
    if (!p.email || !p.last4) return { reply: 'I can help with that. To check it is you, please send the email on your account and the last 4 digits of your phone number.', outcome: 'asked' };
    s.customer = await tools.verify(p.email, p.last4);
    if (!s.customer) {
      s.failedChecks++;
      if (s.failedChecks >= 2) return ticket('support', 'identity could not be confirmed');
      return { reply: "Those details don't match an account. Please check the email and the last 4 digits of your phone number.", outcome: 'asked' };
    }
  }
  const c = s.customer;
  if (!s.orderId) return { reply: 'Which order is this about? The number looks like NH-123456.', outcome: 'asked' };
  const order = await tools.order(s.orderId, c.id);
  // Same reply whether the order does not exist or belongs to someone else.
  if (!order) return { reply: `I can't find order ${s.orderId} on your account. Please check the number.`, outcome: 'asked' };

  if (want === 'status') {
    const text = order.delivered ? `Order ${order.id} was delivered on ${order.delivered}.`
      : order.status === 'cancelled' ? `Order ${order.id} was cancelled.`
      : `Order ${order.id} is ${order.status}; it is due by ${order.promised}.`;
    return { reply: text, outcome: 'answered' };
  }

  if (want === 'cancel') {
    if (!canCancel(order)) return { reply: `Order ${order.id} is already ${order.status}, so it can no longer be cancelled.${order.status === 'dispatched' || order.status === 'delivered' ? ' You can return it once it arrives.' : ''}`, outcome: 'declined' };
    await tools.cancel(c.id, order.id);
    return { reply: `Done: order ${order.id} is cancelled. Your payment of ₹${order.total.toLocaleString('en-IN')} will be refunded to the way you paid.`, outcome: 'acted', action: 'cancel' };
  }

  if (want === 'late') {
    if (!order.delivered && order.promised < today && order.status === 'dispatched') return ticket('support', `order is past its promised date of ${order.promised}`);
    if (!order.delivered) return { reply: `Order ${order.id} is ${order.status} and is due by ${order.promised}.`, outcome: 'answered' };
    const credit = goodwillCredit(order);
    if (!credit) return { reply: `Order ${order.id} arrived on ${order.delivered}, within 3 days of the promised ${order.promised}, so there is no late-delivery credit.`, outcome: 'declined' };
    try {
      await tools.credit(c.id, order.id, credit, 'late delivery');
    } catch {
      return { reply: `Order ${order.id} has already had its late-delivery credit.`, outcome: 'declined' };
    }
    return { reply: `Sorry it was late. I've added ₹${credit} store credit to your account.`, outcome: 'acted', action: 'credit' };
  }

  // Refunds, including damaged items.
  if (needsFraudReview(await tools.refundsLast30Days(c.id, today))) return ticket('trust', 'several refunds in the last 30 days');
  const e = refundEligibility(order, today, c.tier, want === 'damaged');
  if (!e.ok) return { reply: `Sorry, I can't refund this: ${e.why}.`, outcome: 'declined' };
  const who = approver(e.amount);
  if (who !== 'agent') return ticket(who, `refund of ₹${e.amount.toLocaleString('en-IN')} needs ${who} approval`);
  await tools.refund(c.id, order.id, e.amount, e.lines, e.why);
  return { reply: `Done: ₹${e.amount.toLocaleString('en-IN')} will be refunded to your ${order.payment} for order ${order.id}${e.why.startsWith('some') ? ' (items past their window or sold as final sale are not included)' : ''}.`, outcome: 'acted', action: 'refund' };
}
