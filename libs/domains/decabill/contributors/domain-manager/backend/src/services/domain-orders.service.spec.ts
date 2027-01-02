import { RegistrarError, SubscriptionStatus } from '@forepath/decabill/backend/util-contributor-host';
import { ConflictException } from '@nestjs/common';

import { DAY_MS } from '../constants/domain-manager.constants';
import { createDomainProcess, inDays, NOW, ZONE_NS } from '../testing/domain-process.testing';

describe('DomainOrdersService', () => {
  beforeEach(() => jest.useFakeTimers({ now: NOW, doNotFake: ['nextTick', 'setImmediate'] }));
  afterEach(() => jest.useRealTimers());

  it('registers, creates the zone, sets its nameservers and switches the automatic renewal off', async () => {
    const t = createDomainProcess();

    await t.service.provision('s1');

    expect(t.paid.register).toBe(1);
    expect(t.domain).toMatchObject({ status: 'active', zoneState: 'ready', nameservers: ZONE_NS, autoRenew: false });
    expect(t.api.setNameservers).toHaveBeenCalledWith('example.com', ZONE_NS, {});
    expect(t.reported()).toEqual(['ready']);
    expect(t.published()).toEqual(['domain.activated']);
    expect(t.operations.map((entry) => entry.status)).toEqual(['succeeded']);
  });

  it('ends an order whose subscription is over without buying', async () => {
    const t = createDomainProcess();

    t.subscription.status = SubscriptionStatus.CANCELED;
    await t.service.runDue();

    expect(t.paid.register).toBe(0);
    expect(t.domain.status).toBe('ended');
  });

  it('looks a lost answer up and never sends the order again', async () => {
    const t = createDomainProcess();

    t.api.register.mockImplementationOnce(async () => {
      t.paid.register += 1;
      t.registrar.remote = { name: 'example.com', status: 'active', expiresAt: inDays(365) };

      throw new RegistrarError('timeout', 'unknown', 'unreachable');
    });
    await t.service.provision('s1');
    expect(t.domain.status).toBe('pending');
    expect(t.operations[0].status).toBe('unclear');

    await t.after(10 * 60_000);

    expect(t.domain.status).toBe('active');
    expect(t.paid.register).toBe(1);
  });

  it('refuses an unclear order that never appeared, so it can be tried again', async () => {
    const t = createDomainProcess();

    t.api.register.mockRejectedValueOnce(new RegistrarError('timeout', 'unknown', 'unreachable'));
    await t.service.provision('s1');
    await t.after(6 * 60_000);
    expect(t.domain.status).toBe('pending');

    await t.after(61 * 60_000);

    expect(t.domain).toMatchObject({ status: 'failed', errorCode: 'unreachable' });
    expect(t.reported()).toEqual(['failed']);
    expect(t.api.register).toHaveBeenCalledTimes(1);
  });

  it('keeps the order when the operator account has no balance and goes on once it has', async () => {
    const t = createDomainProcess();

    t.api.register.mockRejectedValueOnce(new RegistrarError('balance', 'refused', 'insufficient_balance'));
    await t.service.provision('s1');
    expect(t.domain).toMatchObject({ status: 'ordered', errorCode: 'insufficient_balance' });

    await t.after(16 * 60_000);

    expect(t.domain).toMatchObject({ status: 'active', errorCode: null });
  });

  it('refuses the order when the own account of the customer has no balance', async () => {
    const t = createDomainProcess({ domain: { customerCloudAccountId: 'a1' } });

    t.api.register.mockRejectedValueOnce(new RegistrarError('balance', 'refused', 'insufficient_balance'));
    await t.service.provision('s1');

    expect(t.domain.status).toBe('failed');
    expect(t.published()).toEqual(['domain.failed']);
  });

  it.each(['taken', 'premium'] as const)('does not buy a %s name', async (availability) => {
    const t = createDomainProcess();

    t.api.checkAvailability.mockResolvedValueOnce(availability);
    await t.service.provision('s1');

    expect(t.paid.register).toBe(0);
    expect(t.domain).toMatchObject({ status: 'failed', errorCode: 'unavailable' });
  });

  it('forgets the transfer code once it was sent and keeps the nameservers', async () => {
    const t = createDomainProcess({ domain: { action: 'transfer', authCode: 'secret' } });

    await t.service.provision('s1');
    expect(t.domain).toMatchObject({ status: 'pending', authCode: null });
    expect(t.api.transferIn).toHaveBeenCalledWith(expect.objectContaining({ authCode: 'secret' }), {});

    t.registrar.remote = {
      name: 'example.com',
      status: 'active',
      expiresAt: inDays(400),
      nameservers: ['ns.old.example'],
    };
    await t.after(3 * 60_000);

    expect(t.domain).toMatchObject({ status: 'active', zoneState: 'kept', nameservers: ['ns.old.example'] });
    expect(t.api.setNameservers).not.toHaveBeenCalled();
    expect(t.paid.transfer).toBe(1);
  });

  it('connects an existing domain without paying anything', async () => {
    const t = createDomainProcess({
      domain: { action: 'connect', customerCloudAccountId: 'a1' },
      remote: {
        name: 'example.com',
        status: 'active',
        expiresAt: inDays(200, NOW.getTime()),
        nameservers: ['ns.old.example'],
      },
    });

    await t.service.provision('s1');

    expect(t.domain).toMatchObject({ status: 'active', zoneState: 'kept' });
    expect(t.paid).toEqual({ register: 0, renew: 0, transfer: 0 });
  });

  it('leaves a zone of somebody else to staff', async () => {
    const t = createDomainProcess();

    t.dns.ensureDomainZone.mockRejectedValueOnce(new ConflictException('taken'));
    await t.service.provision('s1');

    expect(t.domain).toMatchObject({ status: 'active', zoneState: 'blocked' });
  });

  it.each(['transfer', 'register'] as const)(
    'never hands over a domain that is in the account already (%s with a lost answer)',
    async (action) => {
      const lost = jest.fn(async () => {
        throw new RegistrarError('timeout', 'unknown', 'unreachable');
      });
      const t = createDomainProcess({
        domain: { action, authCode: 'code' },
        remote: { name: 'example.com', status: 'active', expiresAt: inDays(200) },
        api: { transferIn: lost, register: lost },
      });

      await t.service.provision('s1');
      await t.after(DAY_MS / 24);

      expect(lost).not.toHaveBeenCalled();
      expect(t.domain).toMatchObject({ status: 'failed', errorCode: 'unavailable', activatedAt: null });
      expect(t.published()).toEqual(['domain.failed']);
    },
  );
});
