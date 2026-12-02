import { ForbiddenException } from '@nestjs/common';

import { DunningStatus } from '../constants/dunning.constants';

import { caseReachesThreshold, DunningOrderGateService } from './dunning-order-gate.service';

describe('caseReachesThreshold', () => {
  it('compares levels and collection', () => {
    expect(caseReachesThreshold({ status: DunningStatus.ACTIVE, level: 2 }, 2)).toBe(true);
    expect(caseReachesThreshold({ status: DunningStatus.ACTIVE, level: 1 }, 2)).toBe(false);
    expect(caseReachesThreshold({ status: DunningStatus.PAUSED, level: 3 }, 'collection')).toBe(false);
    expect(caseReachesThreshold({ status: DunningStatus.IN_COLLECTION, level: 3 }, 'collection')).toBe(true);
    expect(caseReachesThreshold({ status: DunningStatus.IN_COLLECTION, level: 0 }, 5)).toBe(true);
    expect(caseReachesThreshold({ status: DunningStatus.CLOSED, level: 3 }, 1)).toBe(false);
    expect(caseReachesThreshold({ status: DunningStatus.ACTIVE, level: 9 }, 'off')).toBe(false);
  });
});

describe('DunningOrderGateService', () => {
  const config = { getDunningConfig: jest.fn() };
  const cases = { findOpenByUserId: jest.fn() };
  const gate = new DunningOrderGateService(config as never, cases as never);

  it('does not query cases while the block is off', async () => {
    config.getDunningConfig.mockReturnValue({ orderBlockThreshold: 'off' });

    await expect(gate.assertCustomerMayOrder('u1')).resolves.toBeUndefined();
    expect(cases.findOpenByUserId).not.toHaveBeenCalled();
  });

  it('blocks customers with a case at the threshold', async () => {
    config.getDunningConfig.mockReturnValue({ orderBlockThreshold: 2 });
    cases.findOpenByUserId.mockResolvedValue([{ status: DunningStatus.ACTIVE, level: 2 }]);

    await expect(gate.assertCustomerMayOrder('u1')).rejects.toBeInstanceOf(ForbiddenException);

    cases.findOpenByUserId.mockResolvedValue([{ status: DunningStatus.ACTIVE, level: 1 }]);

    await expect(gate.assertCustomerMayOrder('u1')).resolves.toBeUndefined();
  });
});
