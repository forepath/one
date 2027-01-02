import { RegistrarError } from '@forepath/decabill/backend/util-contributor-host';

import { DAY_MS } from '../constants/domain-manager.constants';
import type { DomainEntity } from '../entities/domain.entity';
import { createManagedDomain, DS } from '../testing/managed-domain.testing';

const OWN = { userId: 'u1' };
const code = (value: string): object => ({ response: expect.objectContaining({ code: value }) });

describe('DomainChangesService', () => {
  it('answers a change that fails at the operator account without the reason', async () => {
    const reject = async (more: Partial<DomainEntity>) => {
      const t = createManagedDomain(more);

      t.api.setLock.mockRejectedValue(new RegistrarError('no', 'refused', 'credentials_rejected'));

      return await t.changes.setLock(OWN, 'd1', false).catch((error) => error.getResponse());
    };

    expect(await reject({})).toMatchObject({ statusCode: 503, reason: 'unreachable' });
    expect(await reject({ customerCloudAccountId: 'a1' })).toMatchObject({
      statusCode: 400,
      reason: 'credentials_rejected',
    });
  });

  it('refuses changes while suspended, busy, unsupported or over', async () => {
    const suspended = createManagedDomain();

    suspended.item.suspendedAt = new Date();
    await expect(suspended.changes.setLock(OWN, 'd1', false)).rejects.toMatchObject({ status: 403 });

    const busy = createManagedDomain();

    busy.domains.lock.mockResolvedValueOnce(false);
    await expect(busy.changes.setLock(OWN, 'd1', false)).rejects.toMatchObject(code('DOMAIN_BUSY'));

    await expect(
      createManagedDomain({}, { transferLock: false }).changes.setLock(OWN, 'd1', false),
    ).rejects.toMatchObject(code('DOMAIN_NOT_SUPPORTED'));
    await expect(
      createManagedDomain({ contractEndedAt: new Date() }).changes.setLock(OWN, 'd1', false),
    ).rejects.toMatchObject(code('DOMAIN_INACTIVE'));
  });

  it('frees the domain and hides the text of the registrar when a change fails', async () => {
    const t = createManagedDomain();

    t.api.setLock.mockRejectedValueOnce(new RegistrarError('raw text with details', 'refused', 'rejected'));
    const error = await t.changes.setLock(OWN, 'd1', false).catch((failure) => failure);

    expect(JSON.stringify(error.response)).not.toContain('raw text');
    expect(error).toMatchObject(code('DOMAIN_REGISTRAR_ERROR'));
    expect(t.domains.unlock).toHaveBeenCalled();
  });

  it('removes the keys before it changes the nameservers', async () => {
    const t = createManagedDomain({ dsRecords: [DS] });

    await t.changes.setNameservers(OWN, 'd1', { mode: 'external', nameservers: ['a.example.net', 'b.example.net'] });

    expect(t.calls).toEqual(['ds', 'nameservers']);
    expect(t.domain).toMatchObject({ nameserverMode: 'external', dsRecords: [], zoneState: 'kept' });
  });

  it.each([[['only.example.net']], [['bad name', 'b.example.net']], [undefined]])(
    'refuses nameservers %j',
    async (names) => {
      await expect(
        createManagedDomain().changes.setNameservers(OWN, 'd1', { mode: 'external', nameservers: names }),
      ).rejects.toMatchObject({ status: 400 });
    },
  );

  it('signs the zone and publishes its key; switching off keeps the zone signed', async () => {
    const t = createManagedDomain();

    await t.changes.setDnssec(OWN, 'd1', { enabled: true });
    expect(t.api.setDsRecords).toHaveBeenCalledWith('example.com', [DS], {});

    await t.changes.setDnssec(OWN, 'd1', { enabled: false });
    expect(t.api.setDsRecords).toHaveBeenLastCalledWith('example.com', [], {});
    expect(t.dns.dnssec).toHaveBeenCalledTimes(1);
  });

  it('does not publish anything while the zone has no key yet', async () => {
    const t = createManagedDomain();

    t.dns.dnssec.mockResolvedValueOnce({ ds: null });
    await expect(t.changes.setDnssec(OWN, 'd1', { enabled: true })).rejects.toMatchObject({ status: 400 });
    expect(t.calls).toEqual([]);
  });

  it('needs the keys of external nameservers', async () => {
    const t = createManagedDomain({ zoneState: 'kept', nameserverMode: 'external' });

    await expect(t.changes.setDnssec(OWN, 'd1', { enabled: true })).rejects.toMatchObject({ status: 400 });
    await t.changes.setDnssec(OWN, 'd1', { enabled: true, dsRecords: [{ ...DS, digest: 'ab' }] });
    expect(t.domain.dsRecords).toEqual([DS]);
  });

  it('shows the transfer code only after a confirmation and never records it', async () => {
    const t = createManagedDomain({ contractEndedAt: new Date() });

    t.assertConfirmed.mockRejectedValueOnce(new Error('wrong password'));
    await expect(t.changes.revealAuthCode(OWN, { userId: 'u1' }, 'd1', {})).rejects.toThrow('wrong password');
    expect(t.api.getAuthCode).not.toHaveBeenCalled();

    await expect(t.changes.revealAuthCode(OWN, { userId: 'u1' }, 'd1', {})).resolves.toEqual({ authCode: 'code-123' });
    expect(JSON.stringify([t.events.record.mock.calls, t.domains.update.mock.calls])).not.toContain('code-123');
  });

  it('renews early only from 90 days before the expiry and while the contract goes on', async () => {
    await expect(
      createManagedDomain({ expiresAt: new Date(Date.now() + 200 * DAY_MS) }).changes.renew(OWN, 'd1'),
    ).rejects.toMatchObject(code('DOMAIN_NOT_SUPPORTED'));

    const ending = createManagedDomain();

    ending.contract.endsAt = ending.domain.expiresAt;
    await expect(ending.changes.renew(OWN, 'd1')).rejects.toMatchObject(code('DOMAIN_INACTIVE'));

    const t = createManagedDomain();

    await t.changes.renew(OWN, 'd1');
    expect(t.renewals.renew).toHaveBeenCalledTimes(1);
  });

  it('tries only refused orders again; a transfer needs a new code', async () => {
    await expect(createManagedDomain().changes.retry(OWN, 'd1', {})).rejects.toMatchObject(code('DOMAIN_INACTIVE'));

    const t = createManagedDomain({ status: 'failed', action: 'transfer', activatedAt: null });

    await expect(t.changes.retry(OWN, 'd1', {})).rejects.toMatchObject(code('DOMAIN_AUTH_CODE_REQUIRED'));
    await t.changes.retry(OWN, 'd1', { authCode: ' new ' });
    expect(t.domain).toMatchObject({ status: 'ordered', authCode: 'new' });
    expect(t.core.report).toHaveBeenCalledWith(expect.objectContaining({ type: 'retrying' }));
    expect(t.lifecycle.run).toHaveBeenCalled();
  });

  it('does not put an order back that another request took up in the meantime', async () => {
    const t = createManagedDomain({ status: 'failed', activatedAt: null });

    t.domains.reopen.mockResolvedValueOnce(false);
    await expect(t.changes.retry(OWN, 'd1', {})).rejects.toMatchObject(code('DOMAIN_BUSY'));
    expect(t.core.report).not.toHaveBeenCalled();
    expect(t.lifecycle.run).not.toHaveBeenCalled();
  });
});
