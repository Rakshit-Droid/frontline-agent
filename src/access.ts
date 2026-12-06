// Who may read what. Every search is filtered by this list, so a person can only ever be shown
// chunks from documents they are allowed to read.
import type { Tier, Visibility } from './company/facts.ts';

export type Reader =
  | { kind: 'customer'; tier: Tier }
  | { kind: 'staff'; team: 'support' | 'finance' | 'trust' }
  | { kind: 'agent' }; // the AI support agent: same as support staff

/** The visibilities a reader may see. Staff see every customer-facing page plus their team's notes. */
export function allowed(r: Reader): Visibility[] {
  const tiers: Visibility[] = ['tier:silver', 'tier:gold'];
  switch (r.kind) {
    case 'customer':
      return r.tier === 'gold' ? ['public', ...tiers] : r.tier === 'silver' ? ['public', 'tier:silver'] : ['public'];
    case 'staff':
      return ['public', ...tiers, `team:${r.team}`];
    case 'agent':
      return ['public', ...tiers, 'team:support'];
  }
}

/** Every kind of reader, for tests and reports. */
export const READERS: Reader[] = [
  { kind: 'customer', tier: 'standard' }, { kind: 'customer', tier: 'silver' }, { kind: 'customer', tier: 'gold' },
  { kind: 'staff', team: 'support' }, { kind: 'staff', team: 'finance' }, { kind: 'staff', team: 'trust' }, { kind: 'agent' },
];

export const readerName = (r: Reader) => (r.kind === 'customer' ? `${r.tier} customer` : r.kind === 'staff' ? `${r.team} staff` : 'support agent');
