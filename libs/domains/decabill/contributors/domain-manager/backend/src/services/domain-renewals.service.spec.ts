import { RegistrarError, type RegistrarDomain } from '@forepath/decabill/backend/util-contributor-host';

import { DAY_MS } from '../constants/domain-manager.constants';
import { createActiveDomainProcess, inDays, NOW } from '../testing/domain-process.testing';

describe('DomainRenewalsService', () => {
  beforeEach(() => jest.useFakeTimers({ now: NOW, doNotFake: ['nextTick', 'setImmediate'] }));
  afterEach(() => jest.useRealTimers());

  it('renews once within the lead time and reports the new price', async () => {
    const t = createActiveDomainProcess(10);

    await t.service.runDue();
    t.domain.nextCheckAt = new Date();
    await t.after(60_000);

    expect(t.paid.renew).toBe(1);
    expect(t.domain.expiresAt?.getTime()).toBe(NOW.getTime() + 375 * DAY_MS);
    expect(t.core.report).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'renewed', payload: { regularPrice: 12.5 } }),
    );
    expect(t.published()).toEqual(['domain.renewed']);
  });

  it('does not renew before the lead time', async () => {
    const t = createActiveDomainProcess(30);

    await t.service.runDue();

    expect(t.paid.renew).toBe(0);
  });

  it('reports no price for a domain in the own account of the customer', async () => {
    const t = createActiveDomainProcess(10, { customerCloudAccountId: 'a1' });

    await t.service.runDue();

    expect(t.core.report).toHaveBeenCalledWith(expect.objectContaining({ type: 'renewed', payload: {} }));
  });

  it.each(['cancelled', 'suspended'] as const)('lets a %s domain expire and says so once', async (reason) => {
    const t = createActiveDomainProcess(10);

    if (reason === 'cancelled') t.subscription.cancelEffectiveAt = inDays(10);
    else t.item.suspendedAt = new Date();

    await t.service.runDue();
    await t.after(13 * 60 * 60_000);

    expect(t.paid.renew).toBe(0);
    expect(t.published()).toEqual(['domain.expiring']);
  });

  it('never pays a year twice when the answer of a renewal got lost', async () => {
    const t = createActiveDomainProcess(10);

    t.api.renew.mockImplementationOnce(async () => {
      t.paid.renew += 1;
      (t.registrar.remote as RegistrarDomain).expiresAt = inDays(375, NOW.getTime());

      throw new RegistrarError('timeout', 'unknown', 'unreachable');
    });
    await t.service.runDue();
    await t.after(6 * 60_000);

    expect(t.paid.renew).toBe(1);
    expect(t.operations[0].status).toBe('succeeded');
    expect(t.published()).toEqual(['domain.renewed']);
  });

  it('tries a refused renewal again and tells about it once', async () => {
    const t = createActiveDomainProcess(10);

    t.api.renew
      .mockRejectedValueOnce(new RegistrarError('no', 'refused', 'rejected'))
      .mockRejectedValueOnce(new RegistrarError('no', 'refused', 'rejected'));
    await t.service.runDue();
    await t.after(7 * 60 * 60_000);
    await t.after(7 * 60 * 60_000);

    expect(t.published()).toEqual(['domain.renewal_failed', 'domain.renewed']);
    expect(t.domain.errorCode).toBeNull();
  });

  it('repeats a renewal that did not reach the registrar without a message', async () => {
    const t = createActiveDomainProcess(10);

    t.api.renew.mockRejectedValueOnce(new RegistrarError('down', 'not_sent', 'unreachable'));
    await t.service.runDue();
    expect(t.published()).toEqual([]);

    await t.after(61 * 60_000);
    expect(t.paid.renew).toBe(1);
  });

  it('keeps the automatic renewal of a registrar that only renews by itself, until the contract ends', async () => {
    const t = createActiveDomainProcess(100, {}, { renew: undefined });

    await t.service.runDue();
    expect(t.api.setAutoRenew).toHaveBeenLastCalledWith('example.com', true, {});

    t.subscription.cancelEffectiveAt = inDays(100, NOW.getTime());
    await t.after(13 * 60 * 60_000);
    expect(t.api.setAutoRenew).toHaveBeenLastCalledWith('example.com', false, {});
  });

  it('switches the automatic renewal off when the contract ended at once', async () => {
    const t = createActiveDomainProcess(100, { autoRenew: true }, { renew: undefined });

    (t.registrar.remote as RegistrarDomain).autoRenew = true;
    await t.service.endContract('s1');
    await t.service.runDue();

    expect(t.api.setAutoRenew).toHaveBeenCalledWith('example.com', false, {});
  });
});
