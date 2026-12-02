import { SettlementType } from '../../constants/settlement.constants';

import { principalTimeline } from './principal-timeline.util';

describe('principalTimeline', () => {
  it('starts with the balance at the start date and follows later settlements', () => {
    const result = principalTimeline(
      100,
      [
        { type: SettlementType.PAYMENT, amount: 30, occurredAt: '2026-08-15T10:00:00Z' },
        { type: SettlementType.PAYMENT, amount: 10, occurredAt: '2026-07-01T10:00:00Z' },
        { type: SettlementType.PAYMENT_REVERSAL, amount: 30, occurredAt: '2026-08-20T10:00:00Z' },
      ],
      '2026-08-01',
    );

    expect(result.initialPrincipal).toBe(90);
    expect(result.changes).toEqual([
      { effectiveFrom: '2026-08-15', principal: 60 },
      { effectiveFrom: '2026-08-20', principal: 90 },
    ]);
  });

  it('nets overpayments with collected charges and never goes below zero', () => {
    const result = principalTimeline(
      100,
      [
        { type: SettlementType.PAYMENT, amount: 110, occurredAt: '2026-09-01T10:00:00Z' },
        { type: SettlementType.DEFAULT_INTEREST, amount: 10, occurredAt: '2026-09-01T10:00:00Z' },
      ],
      '2026-08-01',
    );

    expect(result.initialPrincipal).toBe(100);
    expect(result.changes.map((c) => c.principal)).toEqual([0, 0]);
  });

  it('uses the final balance without settlements after the start', () => {
    expect(principalTimeline(50, [], '2026-01-01')).toEqual({ initialPrincipal: 50, changes: [] });
  });
});
