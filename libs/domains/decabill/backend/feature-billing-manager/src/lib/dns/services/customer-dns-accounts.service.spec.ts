import { DnsProviderError } from '@forepath/decabill/backend/util-contributor-host';
import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { IsNull, Not } from 'typeorm';

import { CustomerDnsAccountEntity } from '../entities/customer-dns-account.entity';
import { DnsZoneEntity } from '../entities/dns-zone.entity';

import { CustomerDnsAccountsService } from './customer-dns-accounts.service';

jest.mock('@forepath/decabill/backend/util-tenant-query', () => ({ getRequiredTenantId: () => 'default' }));

const ID = '7f3a1c52-6f0f-4f0c-9d5e-0a2f5b1f9c11';
const flush = () => new Promise((resolve) => setImmediate(resolve));

describe('CustomerDnsAccountsService', () => {
  const bound = {
    verifyCredentials: jest.fn(),
    listZones: jest.fn(),
    getZone: jest.fn(),
    listRecords: jest.fn(),
    getType: () => 'mock',
  };
  const bind = jest.fn();
  const provider = {
    getType: () => 'mock',
    getDisplayName: () => 'Mock DNS',
    accounts: {
      fields: [{ envKey: 'MOCK_TOKEN', label: 'API token', sensitive: true, type: 'string' as const, required: true }],
      bind,
    },
  };
  const plain = { getType: () => 'plain', getDisplayName: () => 'Plain' };
  const factory = {
    list: () => [provider, plain],
    findProvider: (type: string) => ({ mock: provider, plain })[type] ?? null,
  };
  const accounts = {
    findOne: jest.fn(),
    find: jest.fn(),
    count: jest.fn(),
    create: jest.fn((data) => data),
    save: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
  };
  const zones = { find: jest.fn() };
  const dataSource = {
    query: jest.fn(),
    getRepository: (entity: unknown) =>
      entity === CustomerDnsAccountEntity ? accounts : entity === DnsZoneEntity ? zones : { find: jest.fn() },
  };
  const publisher = { publish: jest.fn() };
  const emails = { publishCustomerDnsAccountInvalid: jest.fn(), publishCustomerAccountLock: jest.fn() };
  const audit = { log: jest.fn() };
  let service: CustomerDnsAccountsService;
  const customer = { userId: 'user-1', isAdmin: false };
  const account = (overrides: object = {}) => ({
    id: ID,
    tenantId: 'default',
    userId: 'user-1',
    name: 'My DNS',
    providerType: 'mock',
    credentials: { MOCK_TOKEN: 'secret-1' },
    status: 'valid',
    isActive: true,
    lastVerificationError: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  });
  const plans = { assertExists: jest.fn(), listNames: jest.fn(), listAccountModes: jest.fn() };

  beforeEach(() => {
    jest.clearAllMocks();
    bind.mockReturnValue(bound);
    bound.verifyCredentials.mockResolvedValue('valid');
    accounts.findOne.mockResolvedValue(account());
    accounts.count.mockResolvedValue(0);
    accounts.update.mockResolvedValue({ affected: 1 });
    accounts.delete.mockResolvedValue({ affected: 1 });
    accounts.save.mockImplementation(async (data) => ({ ...account(), ...data, id: ID }));
    zones.find.mockResolvedValue([]);
    dataSource.query.mockResolvedValue([{ id: ID, count: 0 }]);
    audit.log.mockResolvedValue(undefined);
    service = new CustomerDnsAccountsService(
      dataSource as never,
      plans,
      factory as never,
      {} as never,
      publisher as never,
      emails as never,
      audit as never,
    );
  });

  it('offers only providers that support own accounts', () => {
    expect(service.supportedProviders().map((entry) => entry.type)).toEqual(['mock']);
  });

  describe('create', () => {
    const dto = { name: ' My DNS ', providerType: 'mock', credentials: { MOCK_TOKEN: ' secret-1 ', OTHER: 'x' } };

    it('verifies and stores only the known fields; nothing leaks into responses, events or the audit log', async () => {
      const response = await service.create('user-1', dto, customer);

      expect(bind).toHaveBeenCalledWith({ MOCK_TOKEN: 'secret-1' });
      expect(accounts.save).toHaveBeenCalledWith(
        expect.objectContaining({ name: 'My DNS', credentials: { MOCK_TOKEN: 'secret-1' }, status: 'valid' }),
      );
      expect(response.credentialsConfigured).toEqual({ MOCK_TOKEN: true });
      expect(JSON.stringify([response, publisher.publish.mock.calls, audit.log.mock.calls])).not.toContain('secret-1');
    });

    it('may be set up before a plan allows it', async () => {
      dataSource.query.mockResolvedValue([]);

      await expect(service.create('user-1', dto, customer)).resolves.toMatchObject({ status: 'valid' });
      expect(bound.verifyCredentials).toHaveBeenCalledTimes(1);
    });

    it.each(['rejected', 'read_only', 'missing'])('refuses %s credentials', async (result) => {
      bound.verifyCredentials.mockResolvedValue(result);

      await expect(service.create('user-1', dto, customer)).rejects.toBeInstanceOf(BadRequestException);
      expect(accounts.save).not.toHaveBeenCalled();
    });

    it('stores accounts of an unreachable provider as unverified: not usable yet', async () => {
      bound.verifyCredentials.mockResolvedValue('unreachable');
      await service.create('user-1', dto, customer);
      expect(accounts.save).toHaveBeenCalledWith(expect.objectContaining({ status: 'unverified' }));

      accounts.findOne.mockResolvedValue(account({ status: 'unverified' }));
      await expect(service.requireUsable('user-1', ID)).rejects.toBeInstanceOf(BadRequestException);
    });

    it('needs a provider that supports it and all required fields', async () => {
      await expect(service.create('user-1', { ...dto, providerType: 'plain' }, customer)).rejects.toBeInstanceOf(
        BadRequestException,
      );
      await expect(service.create('user-1', { ...dto, credentials: {} }, customer)).rejects.toThrow('required');
    });
  });

  it('looks accounts up by owner and tenant', async () => {
    accounts.findOne.mockResolvedValue(null);

    await expect(service.get('user-2', ID)).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.verify('user-2', ID, customer)).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.delete('user-2', ID, customer)).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.listProviderZones('user-2', ID)).rejects.toBeInstanceOf(NotFoundException);
    expect(accounts.findOne).toHaveBeenCalledWith({ where: { id: ID, tenantId: 'default', userId: 'user-2' } });
  });

  describe('provider of a domain', () => {
    const zone = { customerDnsAccountId: ID, providerType: 'mock', ownerUserId: 'user-1', tenantId: 'default' };

    it.each([
      ['a missing account', null],
      ['an account of another customer', account({ userId: 'user-2' })],
      ['an account at another provider', account({ providerType: 'plain' })],
    ])('fails closed for %s', async (_label, row) => {
      accounts.findOne.mockResolvedValue(row);

      await expect(service.providerForZone(zone as never)).rejects.toMatchObject({
        response: expect.objectContaining({ code: 'DNS_ACCOUNT_UNAVAILABLE' }),
      });
      expect(bind).not.toHaveBeenCalled();
    });

    it('notices rejected credentials during use, tells the customer once and passes the error on', async () => {
      const error = new DnsProviderError('denied', false, 403);

      bound.listRecords.mockRejectedValue(error);
      bound.verifyCredentials.mockResolvedValue('rejected');
      const used = await service.providerForZone(zone as never);

      await expect(used.listRecords('ref')).rejects.toBe(error);
      await expect(used.listRecords('ref')).rejects.toBe(error);
      await flush();

      expect(bound.verifyCredentials).toHaveBeenCalledTimes(1);
      expect(accounts.update).toHaveBeenCalledWith({ id: ID }, expect.objectContaining({ status: 'invalid' }));
      expect(emails.publishCustomerDnsAccountInvalid).toHaveBeenCalledTimes(1);
    });
  });

  describe('rotation', () => {
    const rotate = () => service.update('user-1', ID, { credentials: { MOCK_TOKEN: 'secret-2' } }, customer);

    beforeEach(() => zones.find.mockResolvedValue([{ name: 'example.org', providerZoneRef: 'ref-1' }]));

    it('is refused when a connected domain is not visible with the new credentials', async () => {
      bound.getZone.mockResolvedValue(null);
      await expect(rotate()).rejects.toMatchObject({
        response: expect.objectContaining({ code: 'project_mismatch', domain: 'example.org' }),
      });
      bound.getZone.mockRejectedValue(new DnsProviderError('denied', false, 403));
      await expect(rotate()).rejects.toMatchObject({ response: expect.objectContaining({ code: 'project_mismatch' }) });
      expect(accounts.update).not.toHaveBeenCalled();
    });

    it('stores credentials that see all domains', async () => {
      bound.getZone.mockResolvedValue({ name: 'example.org' });
      await rotate();
      expect(accounts.update).toHaveBeenCalledWith(
        { id: ID, tenantId: 'default' },
        expect.objectContaining({ credentials: { MOCK_TOKEN: 'secret-2' }, status: 'valid' }),
      );
    });
  });

  it('is only deleted without connected domains, also when one is connected at the same moment', async () => {
    zones.find.mockResolvedValue([{ name: 'example.org' }]);
    await expect(service.delete('user-1', ID, customer)).rejects.toBeInstanceOf(ConflictException);
    expect(accounts.delete).not.toHaveBeenCalled();

    zones.find.mockResolvedValue([]);
    accounts.delete.mockRejectedValueOnce(Object.assign(new Error('fk'), { code: '23503' }));
    await expect(service.delete('user-1', ID, customer)).rejects.toBeInstanceOf(ConflictException);

    await expect(service.delete('user-1', ID, customer)).resolves.toBeUndefined();
  });

  it('cannot connect further domains while deactivated', async () => {
    accounts.findOne.mockResolvedValue(account({ isActive: false }));

    await expect(service.requireUsable('user-1', ID)).rejects.toThrow('deactivated');
    // Connected domains keep working.
    await expect(
      service.providerForZone({
        customerDnsAccountId: ID,
        providerType: 'mock',
        ownerUserId: 'user-1',
        tenantId: 'default',
      }),
    ).resolves.toBeDefined();
  });

  describe('lock by staff', () => {
    const audits = () => audit.log.mock.calls.map(([entry]) => entry.process);
    const events = () => publisher.publish.mock.calls.map(([type]) => type);
    const owner = customer;
    const given = (overrides: object) =>
      accounts.findOne.mockImplementation(async () => account({ lockedAt: null, ...overrides }));

    it.each([true, false])('locks once and tells the customer once (customer had it active: %s)', async (isActive) => {
      given({ isActive });
      await service.setActiveAsAdmin(ID, false, 'admin-1');

      expect(accounts.update).toHaveBeenCalledWith(
        expect.objectContaining({ id: ID, tenantId: 'default', lockedAt: IsNull() }),
        { isActive: false, lockedAt: expect.any(Date), lockedByUserId: 'admin-1' },
      );
      expect(events()).toEqual(['customer_dns_account.locked']);
      expect(audits()).toEqual(['customer_dns_account.lock']);
      expect(emails.publishCustomerAccountLock).toHaveBeenCalledTimes(1);

      accounts.update.mockResolvedValue({ affected: 0 });
      await service.setActiveAsAdmin(ID, false, 'admin-2');
      expect(events()).toHaveLength(1);
      expect(emails.publishCustomerAccountLock).toHaveBeenCalledTimes(1);
    });

    it('unlocks, activates and tells the customer', async () => {
      given({ isActive: false, lockedAt: new Date() });
      await service.setActiveAsAdmin(ID, true, 'admin-1');

      expect(accounts.update).toHaveBeenCalledWith(expect.objectContaining({ lockedAt: Not(IsNull()) }), {
        isActive: true,
        lockedAt: null,
        lockedByUserId: null,
      });
      expect(events()).toEqual(['customer_dns_account.unlocked']);
      expect(audits()).toEqual(['customer_dns_account.unlock']);
      expect(emails.publishCustomerAccountLock).toHaveBeenCalledTimes(1);
    });

    it('activates an account the customer deactivated without a notice', async () => {
      given({ isActive: false });
      accounts.update.mockResolvedValueOnce({ affected: 0 });
      await service.setActiveAsAdmin(ID, true, 'admin-1');

      expect(accounts.update).toHaveBeenLastCalledWith(expect.objectContaining({ lockedAt: IsNull() }), {
        isActive: true,
      });
      expect(events()).toEqual(['customer_dns_account.updated']);
      expect(emails.publishCustomerAccountLock).not.toHaveBeenCalled();
    });

    it('cannot be lifted, or undone by deleting, by the customer', async () => {
      given({ isActive: false, lockedAt: new Date() });

      const locked = { status: 403, response: expect.objectContaining({ code: 'customer_account_locked' }) };

      await expect(service.update('user-1', ID, { isActive: true }, owner)).rejects.toMatchObject(locked);
      await expect(service.delete('user-1', ID, owner)).rejects.toMatchObject(locked);
      expect(accounts.update).not.toHaveBeenCalled();
      expect(accounts.delete).not.toHaveBeenCalled();
    });

    it('wins over an activation or deletion at the same moment', async () => {
      given({ isActive: false });
      accounts.update.mockResolvedValue({ affected: 0 });
      accounts.delete.mockResolvedValue({ affected: 0 });

      await expect(service.update('user-1', ID, { isActive: true }, owner)).rejects.toMatchObject({ status: 403 });
      await expect(service.delete('user-1', ID, owner)).rejects.toMatchObject({ status: 403 });
      expect(accounts.delete).toHaveBeenCalledWith(expect.objectContaining({ lockedAt: IsNull() }));
      expect(events()).toEqual([]);
    });

    it('leaves the lock alone when the customer renames the account', async () => {
      given({ isActive: false, lockedAt: new Date() });

      await expect(service.update('user-1', ID, { name: 'Renamed' }, owner)).resolves.toMatchObject({
        isActive: false,
        lockedAt: expect.any(String),
      });
      expect(accounts.update).toHaveBeenCalledWith(expect.anything(), { name: 'Renamed' });
    });
  });

  it('names the lock when a further domain should be connected', async () => {
    accounts.findOne.mockResolvedValue(account({ isActive: false, lockedAt: new Date() }));
    await expect(service.requireUsable('user-1', ID)).rejects.toMatchObject({ status: 403 });
  });
});
