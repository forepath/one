import { BadRequestException, ServiceUnavailableException } from '@nestjs/common';

import { DNS_MANAGER_SETTINGS } from '../constants/dns-manager.settings';
import { DnsEventsService } from '../services/dns-events.service';

import { DnsDomainChecksJob } from './dns-domain-checks.job';

const DAY = 24 * 60 * 60_000;
const NOW = new Date('2026-12-28T12:00:00Z');
const daysAgo = (days: number) => new Date(NOW.getTime() - days * DAY);

describe('DnsDomainChecksJob', () => {
  const zones = {
    findDueForCheck: jest.fn(),
    findUnusedNeverActivated: jest.fn(),
    setExpiryWarnedAt: jest.fn(),
    markChecked: jest.fn(),
    findByIdOrThrow: jest.fn(),
  };
  const grants = { findByZoneId: jest.fn() };
  const zonesService = { refreshFromProvider: jest.fn() };
  const ownDomains = { remove: jest.fn() };
  const publish = jest.fn();
  const cleanups = { listDue: jest.fn(), postpone: jest.fn(), delete: jest.fn() };
  const manager = { deleteUnchangedRecord: jest.fn() };
  const accounts = { summaries: jest.fn() };
  const job = new DnsDomainChecksJob(
    zones as never,
    grants as never,
    zonesService as never,
    ownDomains as never,
    new DnsEventsService({ publish }),
    cleanups as never,
    manager as never,
    accounts as never,
    DNS_MANAGER_SETTINGS.values,
  );
  const zone = (overrides: object = {}) => ({
    id: 'zone-1',
    name: 'example.org',
    status: 'pending',
    ownerUserId: 'user-1',
    createdAt: daysAgo(24),
    expiryWarnedAt: null,
    ...overrides,
  });

  beforeEach(() => {
    jest.resetAllMocks();
    delete process.env['BILLING_DNS_PENDING_DOMAIN_DAYS'];
    cleanups.listDue.mockResolvedValue([]);
    accounts.summaries.mockResolvedValue(new Map([['account-1', { status: 'valid' }]]));
    zones.findDueForCheck.mockResolvedValue([]);
    zones.findUnusedNeverActivated.mockResolvedValue([]);
    grants.findByZoneId.mockResolvedValue([]);
    zonesService.refreshFromProvider.mockImplementation(async (entry) => entry);
  });

  afterAll(() => delete process.env['BILLING_DNS_PENDING_DOMAIN_DAYS']);

  describe('records of ended services', () => {
    const entry = (overrides: object = {}) => ({
      id: 'c1',
      zoneId: 'zone-1',
      zone: zone(),
      recordId: 'r1',
      recordType: 'A',
      name: 'shop.example.org',
      attempts: 1,
      ...overrides,
    });

    it('are removed on a later attempt', async () => {
      cleanups.listDue.mockResolvedValue([entry()]);
      await job.run({ now: NOW });
      expect(cleanups.delete).toHaveBeenCalledWith('c1');
      expect(publish).not.toHaveBeenCalled();
    });

    it('are left after the third failure and reported once per domain', async () => {
      manager.deleteUnchangedRecord.mockRejectedValue(new Error('rejected'));
      cleanups.listDue.mockResolvedValue([entry()]);
      await job.run({ now: NOW });
      expect(cleanups.postpone).toHaveBeenCalledTimes(1);
      expect(cleanups.delete).not.toHaveBeenCalled();

      cleanups.listDue.mockResolvedValue([
        entry({ attempts: 2 }),
        entry({ id: 'c2', name: 'api.example.org', attempts: 2 }),
      ]);
      await job.run({ now: NOW });
      expect(cleanups.delete).toHaveBeenCalledTimes(2);
      const records = 'shop.example.org (A), api.example.org (A)';

      expect(publish).toHaveBeenCalledTimes(1);
      expect(publish).toHaveBeenCalledWith(
        'dns_zone.records_left',
        expect.objectContaining({ id: 'zone-1', records }),
        'user-1',
        { userId: 'user-1', context: { domain: 'example.org', records } },
      );
    });
  });

  it('checks due domains quietly and goes on after a failure', async () => {
    zones.findDueForCheck.mockResolvedValue([zone(), zone({ id: 'zone-2' })]);
    zonesService.refreshFromProvider.mockRejectedValueOnce(new Error('provider down'));

    await job.run({ now: NOW });

    expect(zonesService.refreshFromProvider).toHaveBeenCalledTimes(2);
    expect(zonesService.refreshFromProvider).toHaveBeenLastCalledWith(expect.objectContaining({ id: 'zone-2' }), {
      quiet: true,
    });
    // The failed one goes to the end of the queue, so that it never holds up the others.
    expect(zones.markChecked).toHaveBeenCalledTimes(1);
    expect(zones.markChecked).toHaveBeenCalledWith('zone-1', NOW);
  });

  it('asks only for domains whose next step is due', async () => {
    await job.run({ now: NOW });

    expect(zones.findUnusedNeverActivated).toHaveBeenCalledWith({
      announceBefore: daysAgo(23),
      removeBefore: daysAgo(30),
      warnedBefore: daysAgo(7),
      limit: 50,
    });
  });

  describe('an expired domain that cannot be checked', () => {
    const expired = (overrides: object = {}) =>
      zone({ createdAt: daysAgo(31), expiryWarnedAt: daysAgo(8), customerDnsAccountId: 'account-1', ...overrides });

    it.each([
      ['refuses the request', 'valid', new BadRequestException('rejected')],
      ['is known to have rejected credentials', 'invalid', new Error('failed')],
    ])('is disconnected when the own account %s', async (_label, status, error) => {
      accounts.summaries.mockResolvedValue(new Map([['account-1', { status }]]));
      zones.findUnusedNeverActivated.mockResolvedValue([expired()]);
      zones.findByIdOrThrow.mockResolvedValue(expired());
      zonesService.refreshFromProvider.mockRejectedValue(error);

      await job.run({ now: NOW });

      expect(ownDomains.remove).toHaveBeenCalledTimes(1);
    });

    it.each([
      ['the provider is down', {}, new ServiceUnavailableException()],
      ["it is at the operator's DNS", { customerDnsAccountId: null }, new BadRequestException('rejected')],
    ])('stays and is tried again later when %s', async (_label, overrides, error) => {
      zones.findUnusedNeverActivated.mockResolvedValue([expired(overrides)]);
      zonesService.refreshFromProvider.mockRejectedValue(error);

      await job.run({ now: NOW });

      expect(ownDomains.remove).not.toHaveBeenCalled();
      expect(zones.markChecked).toHaveBeenCalledWith('zone-1', NOW);
    });
  });

  it('announces the removal first and never removes in the same step', async () => {
    zones.findUnusedNeverActivated.mockResolvedValue([zone({ createdAt: daysAgo(90) })]);

    await job.run({ now: NOW });

    expect(zones.setExpiryWarnedAt).toHaveBeenCalledWith('zone-1', NOW);
    // Late announcements still leave the full week.
    const removalAt = new Date(NOW.getTime() + 7 * DAY);

    expect(publish).toHaveBeenCalledWith(
      'dns_zone.expiring',
      expect.objectContaining({ id: 'zone-1', removalAt: removalAt.toISOString() }),
      'user-1',
      { userId: 'user-1', context: { domain: 'example.org', removalAt } },
    );
    expect(ownDomains.remove).not.toHaveBeenCalled();
  });

  it('says that a domain in an own DNS account is only disconnected', async () => {
    zones.findUnusedNeverActivated.mockResolvedValue([
      zone({ createdAt: daysAgo(90), customerDnsAccountId: 'account-1' }),
    ]);

    await job.run({ now: NOW });

    expect(publish).toHaveBeenCalledWith('dns_zone.expiring', expect.anything(), 'user-1', {
      userId: 'user-1',
      context: expect.objectContaining({ inOwnAccount: true }),
    });
  });

  it('waits for the end of the notice period', async () => {
    zones.findUnusedNeverActivated.mockResolvedValue([zone({ createdAt: daysAgo(40), expiryWarnedAt: daysAgo(6) })]);

    await job.run({ now: NOW });

    expect(ownDomains.remove).not.toHaveBeenCalled();
  });

  it('removes it afterwards and tells the customer', async () => {
    zones.findUnusedNeverActivated.mockResolvedValue([zone({ createdAt: daysAgo(31), expiryWarnedAt: daysAgo(8) })]);

    await job.run({ now: NOW });

    expect(ownDomains.remove).toHaveBeenCalledTimes(1);
    expect(publish).toHaveBeenCalledWith('dns_zone.expired', expect.anything(), 'user-1', {
      userId: 'user-1',
      context: { domain: 'example.org' },
    });
  });

  it.each([
    ['delegated', { status: 'active' }, []],
    ['assigned to a service', {}, [{ id: 'grant-1' }]],
  ])('keeps a domain that was %s in the last moment', async (_label, refreshed, assigned) => {
    zones.findUnusedNeverActivated.mockResolvedValue([zone({ createdAt: daysAgo(31), expiryWarnedAt: daysAgo(8) })]);
    zonesService.refreshFromProvider.mockImplementation(async (entry) => ({ ...entry, ...refreshed }));
    grants.findByZoneId.mockResolvedValue(assigned);

    await job.run({ now: NOW });

    expect(ownDomains.remove).not.toHaveBeenCalled();
  });

  it('never removes domains when the setting is 0', async () => {
    process.env['BILLING_DNS_PENDING_DOMAIN_DAYS'] = '0';

    await job.run({ now: NOW });

    expect(zones.findUnusedNeverActivated).not.toHaveBeenCalled();
  });
});
