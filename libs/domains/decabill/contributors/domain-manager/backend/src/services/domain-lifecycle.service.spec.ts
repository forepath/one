import { SubscriptionStatus } from '@forepath/decabill/backend/util-contributor-host';

import { createActiveDomainProcess, createDomainProcess, NOW } from '../testing/domain-process.testing';

describe('DomainLifecycleService', () => {
  beforeEach(() => jest.useFakeTimers({ now: NOW, doNotFake: ['nextTick', 'setImmediate'] }));
  afterEach(() => jest.useRealTimers());

  it('waits while staff has to confirm the order and orders afterwards', async () => {
    const t = createDomainProcess();

    t.subscription.status = SubscriptionStatus.PENDING_CONFIRMATION;
    await t.service.runDue();
    expect(t.paid.register).toBe(0);
    expect(t.domain.status).toBe('ordered');

    t.subscription.status = SubscriptionStatus.ACTIVE;
    await t.service.provision('s1');
    expect(t.paid.register).toBe(1);
  });

  it('stops everything after the contract, without deleting the domain', async () => {
    const t = createActiveDomainProcess(10);

    await t.service.endContract('s1');
    await t.service.runDue();

    expect(t.domain).toMatchObject({ status: 'active', contractEndedAt: NOW });
    expect(t.paid.renew).toBe(0);
    expect(t.api.setAutoRenew).not.toHaveBeenCalledWith('example.com', true, {});
  });

  it('leaves a domain in an own account alone after the contract', async () => {
    const t = createActiveDomainProcess(10, { customerCloudAccountId: 'a1' });

    await t.service.endContract('s1');

    expect(t.domain.status).toBe('ended');
    expect(t.published()).toEqual(['domain.ended']);
  });

  it('skips a domain another process works on', async () => {
    const t = createActiveDomainProcess(10);

    t.domains.lock.mockResolvedValueOnce(false);
    await t.service.runDue();

    expect(t.api.getDomain).not.toHaveBeenCalled();
  });
});
