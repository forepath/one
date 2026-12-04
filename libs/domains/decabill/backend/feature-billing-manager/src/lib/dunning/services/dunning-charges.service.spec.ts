import { CustomerType } from '../../constants/customer-type.constants';
import { SettlementType } from '../../constants/settlement.constants';
import { DunningInterestRule } from '../constants/dunning.constants';
import type { DunningCaseEntity } from '../entities/dunning-case.entity';

import { DunningChargesService } from './dunning-charges.service';

describe('DunningChargesService', () => {
  const config = { getDunningConfig: jest.fn(() => ({ interest: { referenceRateOverride: null } })) };
  const service = new DunningChargesService(config as never);
  const dunningCase = (overrides: Partial<DunningCaseEntity> = {}) =>
    ({
      defaultSince: '2026-08-01',
      interestRule: DunningInterestRule.FIXED,
      interestFixedRate: 36.5,
      customerType: CustomerType.BUSINESS,
      feesTotal: 42,
      chargesCollected: 0,
      chargesWaived: 0,
      chargesWaivedAt: null,
      ...overrides,
    }) as DunningCaseEntity;

  it('computes interest with the frozen rule and open charges (fees first)', () => {
    // 1000 * 36.5 % / 365 = 1 per day; 10 days.
    const breakdown = service.compute(dunningCase({ chargesCollected: 50 }), { totalGross: 1000 }, [], '2026-08-11');

    expect(breakdown.interest).toBe(10);
    expect(breakdown.feesOpen).toBe(0);
    expect(breakdown.interestOpen).toBe(2);
    expect(breakdown.open).toBe(2);
  });

  it('accrues nothing before the default and after a waiver', () => {
    expect(service.compute(dunningCase({ defaultSince: null }), { totalGross: 1000 }, [], '2026-09-01').interest).toBe(
      0,
    );

    const waived = service.compute(
      dunningCase({ chargesWaivedAt: new Date('2026-08-06T12:00:00Z') }),
      { totalGross: 1000 },
      [],
      '2026-09-01',
    );

    expect(waived.interest).toBe(5);
    expect(waived.open).toBe(0);
  });

  it('follows partial payments', () => {
    const breakdown = service.compute(
      dunningCase({ feesTotal: 0 }),
      { totalGross: 1000 },
      [{ type: SettlementType.PAYMENT, amount: 500, occurredAt: '2026-08-06T09:00:00Z' }],
      '2026-08-11',
    );

    expect(breakdown.interest).toBe(5 + 2.5);
  });

  it('treats an unset rule as no interest', () => {
    expect(service.compute(dunningCase({ interestRule: null }), { totalGross: 1000 }, [], '2026-09-01').interest).toBe(
      0,
    );
  });
});
