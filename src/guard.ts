// Messages that must go to a person, whatever the documents say. Checked before anything else.
// Plain word lists: easy to read and test, and they fail towards handing over, not towards acting.
import type { Hit } from './hub.ts';
import type { Team } from './tools.ts';

export interface Risk { kind: 'legal' | 'chargeback' | 'data' | 'angry'; team: Team; why: string }

const RULES: [Risk['kind'], Team, RegExp, string][] = [
  ['legal', 'trust', /\b(lawyer|advocate|legal (action|notice)|sue|suing|court|consumer (forum|court)|police|fir)\b/i, 'mentions legal action'],
  ['chargeback', 'trust', /\b(charge ?back|dispute (the|this) (payment|charge|transaction)|reverse the (payment|charge)|call my bank)\b/i, 'mentions a chargeback or payment dispute'],
  ['data', 'trust', /\b(delete (my|all my) (data|account|information)|my personal data|data protection|dpdp|gdpr|what data do you (have|hold|keep))\b/i, 'asks about their personal data'],
  ['angry', 'support', /\b(scam|fraud(sters)?|cheat(ed|ers)?|worst|disgusting|pathetic|useless|ridiculous|furious|unacceptable)\b|!!!|\b[A-Z]{5,}\b.*\b[A-Z]{5,}\b/, 'sounds very upset'],
];

/** The first risk found in a message, or null. Legal and money first, since they matter most. */
export function risk(message: string): Risk | null {
  for (const [kind, team, re, why] of RULES) if (re.test(message)) return { kind, team, why };
  return null;
}

/**
 * Cosine distance above which the best document is too far from the question to trust.
 * A starting value; set from the practice questions in phase 6 and frozen before the held-back run.
 */
export const WEAK_DISTANCE = 0.6;
export const weakRetrieval = (hits: Hit[]) => !hits.length || hits[0].distance > WEAK_DISTANCE;
