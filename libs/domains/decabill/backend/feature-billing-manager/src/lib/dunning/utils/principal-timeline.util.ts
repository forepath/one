import {
  BALANCE_INCREASING_SETTLEMENT_TYPES,
  BALANCE_REDUCING_SETTLEMENT_TYPES,
  type SettlementType,
} from '../../constants/settlement.constants';
import { roundMoney } from '../../utils/settlement-state.util';

import type { PrincipalChange } from './dunning-interest.util';

export interface SettlementLikeForTimeline {
  type: SettlementType;
  amount: number | string;
  occurredAt: Date | string;
}

function effectOf(settlement: SettlementLikeForTimeline): number {
  const amount = Number(settlement.amount);

  if (BALANCE_REDUCING_SETTLEMENT_TYPES.includes(settlement.type)) {
    return -amount;
  }

  return BALANCE_INCREASING_SETTLEMENT_TYPES.includes(settlement.type) ? amount : 0;
}

/**
 * Open principal over time from an invoice's settlements: the balance at `startDate` and the balance after each
 * later settlement (a settlement on day D changes the principal from D on). Dunning charge settlements only offset
 * the part of a payment above the principal, so the balance equals the principal at every point (never below 0).
 */
export function principalTimeline(
  totalGross: number | string,
  settlements: SettlementLikeForTimeline[],
  startDate: string,
): { initialPrincipal: number; changes: PrincipalChange[] } {
  const sorted = [...settlements].sort((a, b) => new Date(a.occurredAt).getTime() - new Date(b.occurredAt).getTime());
  let balance = Number(totalGross);
  let initialPrincipal: number | null = null;
  const changes: PrincipalChange[] = [];

  for (const settlement of sorted) {
    const day = new Date(settlement.occurredAt).toISOString().slice(0, 10);

    if (day >= startDate && initialPrincipal === null) {
      initialPrincipal = Math.max(0, roundMoney(balance));
    }

    balance += effectOf(settlement);

    if (day >= startDate) {
      changes.push({ effectiveFrom: day, principal: Math.max(0, roundMoney(balance)) });
    }
  }

  return { initialPrincipal: initialPrincipal ?? Math.max(0, roundMoney(balance)), changes };
}
