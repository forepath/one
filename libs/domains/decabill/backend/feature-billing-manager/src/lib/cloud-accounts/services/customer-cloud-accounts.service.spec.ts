import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { IsNull, Not } from 'typeorm';

import { ProvidersOfAccountsService } from '../../contributor-host/cloud-accounts/providers-of-accounts.service';
import { ServiceTypesOfAccountsService } from '../../contributor-host/cloud-accounts/service-types-of-accounts.service';
import { ServicesOfAccountsService } from '../../contributor-host/cloud-accounts/services-of-accounts.service';
import { ServiceTypeEntity } from '../../entities/service-type.entity';
import { SubscriptionItemEntity } from '../../entities/subscription-item.entity';
import { registerTestClouds } from '../../testing/clouds.testing';
import {
  CustomerCloudAccountEntity,
  CustomerCloudAccountServiceTypeEntity,
} from '../entities/customer-cloud-account.entity';

import { CustomerCloudAccountsService } from './customer-cloud-accounts.service';
import { CustomerCloudCredentialsService } from './customer-cloud-credentials.service';

jest.mock('@forepath/decabill/backend/util-tenant-query', () => ({ getRequiredTenantId: () => 'default' }));

function queryBuilder(result: { many?: unknown[]; count?: number }) {
  const qb: Record<string, jest.Mock> = {};

  for (const method of ['where', 'andWhere', 'innerJoin', 'orderBy', 'addOrderBy', 'take', 'skip']) {
    qb[method] = jest.fn(() => qb);
  }

  qb['getMany'] = jest.fn(async () => result.many ?? []);
  qb['getManyAndCount'] = jest.fn(async () => [result.many ?? [], result.count ?? 0]);

  return qb;
}

describe('CustomerCloudAccountsService', () => {
  beforeAll(() => registerTestClouds());

  const hetzner = {
    id: 'hetzner',
    displayName: 'Hetzner',
    supportsCustomerCloudAccounts: true,
    envDefaultFields: [{ envKey: 'HETZNER_API_TOKEN', label: 'API token', sensitive: true, type: 'string' as const }],
  };
  let accounts: Record<string, jest.Mock>;
  let links: Record<string, jest.Mock>;
  let items: Record<string, jest.Mock>;
  let serviceTypes: ReturnType<typeof queryBuilder>;
  let query: jest.Mock;
  let verifyCredentials: jest.Mock;
  let getServerInfo: jest.Mock;
  let publish: jest.Mock;
  let credentialsRejected: jest.Mock;
  let lockChanged: jest.Mock;
  let log: jest.Mock;
  let service: CustomerCloudAccountsService;

  beforeEach(() => {
    serviceTypes = queryBuilder({
      many: [{ id: 'st-1', name: 'VM', provider: 'hetzner', allowedProviders: ['hetzner'], isActive: true }],
    });
    accounts = {
      findOne: jest.fn(),
      count: jest.fn(async () => 0),
      create: jest.fn((value) => value),
      save: jest.fn(async (value) => ({ id: 'acc-1', createdAt: new Date(), updatedAt: new Date(), ...value })),
      update: jest.fn(async () => ({ affected: 1 })),
      delete: jest.fn(async () => ({ affected: 1 })),
      createQueryBuilder: jest.fn(() => queryBuilder({ many: [] })),
    };
    links = { find: jest.fn(async () => []), count: jest.fn(async () => 1), delete: jest.fn(), insert: jest.fn() };
    items = { createQueryBuilder: jest.fn(() => queryBuilder({ many: [] })) };
    query = jest.fn(async () => []);
    verifyCredentials = jest.fn(async () => ({ valid: true }));
    getServerInfo = jest.fn(async () => ({ serverId: '1' }));
    publish = jest.fn();
    credentialsRejected = jest.fn(async () => undefined);
    lockChanged = jest.fn(async () => undefined);
    log = jest.fn(async () => undefined);

    const repositoryFor = (entity: unknown) =>
      entity === CustomerCloudAccountEntity
        ? accounts
        : entity === CustomerCloudAccountServiceTypeEntity
          ? links
          : entity === SubscriptionItemEntity
            ? items
            : entity === ServiceTypeEntity
              ? { createQueryBuilder: () => serviceTypes, find: async () => [] }
              : {};
    const dataSource = {
      getRepository: repositoryFor,
      query,
      transaction: async (work: (manager: unknown) => Promise<unknown>) =>
        await work({ getRepository: repositoryFor, query }),
    };

    service = new CustomerCloudAccountsService(
      dataSource as never,
      { findByIdForTenant: jest.fn(async () => ({ id: 'user-1' })) } as never,
      { log } as never,
      new ProvidersOfAccountsService(
        {
          getProviders: () => [hetzner],
          getProvider: (id: string) => (id === 'hetzner' ? hetzner : undefined),
        } as never,
        { get: (id: string) => (id === 'hetzner' ? { verifyCredentials, provision: jest.fn() } : undefined) } as never,
        { getServerInfo } as never,
      ),
      new ServiceTypesOfAccountsService(dataSource as never),
      new ServicesOfAccountsService(dataSource as never),
      new CustomerCloudCredentialsService(dataSource as never),
      { publish } as never,
      { credentialsRejected, lockChanged } as never,
    );
  });

  const createDto = {
    name: 'Project A',
    providerId: 'hetzner',
    credentials: { HETZNER_API_TOKEN: 'secret-token' },
    serviceTypeIds: ['st-1'],
  };

  it('lists only providers with verification + provisioning hooks', () => {
    expect(service.supportedProviders().map((p) => p.id)).toEqual(['hetzner']);
    expect(service.providerSupported('digital-ocean')).toBe(false);
  });

  it('creates a verified account and never returns the credentials', async () => {
    accounts.findOne.mockResolvedValue({
      id: 'acc-1',
      userId: 'user-1',
      name: 'Project A',
      providerId: 'hetzner',
      credentials: { HETZNER_API_TOKEN: 'secret-token' },
      status: 'valid',
      isActive: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const response = await service.create('user-1', createDto, { userId: 'user-1', isAdmin: false });

    expect(verifyCredentials).toHaveBeenCalledWith(expect.objectContaining({ apiToken: 'secret-token', strict: true }));
    expect(accounts.save).toHaveBeenCalledWith(expect.objectContaining({ status: 'valid', tenantId: 'default' }));
    expect(JSON.stringify(response)).not.toContain('secret-token');
    expect(response.credentialsConfigured).toEqual({ HETZNER_API_TOKEN: true });
    expect(publish).toHaveBeenCalledWith(
      'customer_cloud_account.created',
      expect.not.objectContaining({ credentials: expect.anything() }),
      'user-1',
    );
  });

  it('refuses rejected and read-only credentials', async () => {
    verifyCredentials.mockResolvedValueOnce({ valid: false, error: 'credentials_rejected' });

    await expect(service.create('user-1', createDto, { isAdmin: false })).rejects.toBeInstanceOf(BadRequestException);

    verifyCredentials.mockResolvedValueOnce({ valid: false, error: 'credentials_read_only' });

    await expect(service.create('user-1', createDto, { isAdmin: false })).rejects.toBeInstanceOf(BadRequestException);
    expect(accounts.save).not.toHaveBeenCalled();
  });

  it('keeps unverified accounts when the provider is unreachable', async () => {
    verifyCredentials.mockResolvedValueOnce({ valid: false, error: 'provider_unreachable' });
    accounts.findOne.mockResolvedValue({
      id: 'acc-1',
      userId: 'user-1',
      providerId: 'hetzner',
      credentials: {},
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    await service.create('user-1', createDto, { isAdmin: false });

    expect(accounts.save).toHaveBeenCalledWith(expect.objectContaining({ status: 'unverified' }));
  });

  it('may be set up without service types', async () => {
    accounts.findOne.mockResolvedValue({
      id: 'acc-1',
      userId: 'user-1',
      providerId: 'hetzner',
      credentials: {},
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    await service.create('user-1', { ...createDto, serviceTypeIds: [] }, { isAdmin: false });
    await service.create('user-1', { ...createDto, serviceTypeIds: undefined }, { isAdmin: false });

    expect(accounts.save).toHaveBeenCalledTimes(2);
  });

  it('rejects unsupported providers, missing credentials and foreign service types', async () => {
    await expect(
      service.create('user-1', { ...createDto, providerId: 'digital-ocean' }, { isAdmin: false }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      service.create('user-1', { ...createDto, credentials: {} }, { isAdmin: false }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      service.create('user-1', { ...createDto, serviceTypeIds: ['st-other'] }, { isAdmin: false }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('enforces the per-customer limit', async () => {
    accounts.count.mockResolvedValue(50);

    await expect(service.create('user-1', createDto, { isAdmin: false })).rejects.toBeInstanceOf(BadRequestException);
  });

  it('scopes reads to the owner (other customers get a 404)', async () => {
    accounts.findOne.mockResolvedValue(null);

    await expect(service.get('user-2', 'acc-1')).rejects.toBeInstanceOf(NotFoundException);
    expect(accounts.findOne).toHaveBeenCalledWith({ where: { id: 'acc-1', tenantId: 'default', userId: 'user-2' } });
  });

  it('refuses a rotation whose credentials cannot see the running servers', async () => {
    accounts.findOne.mockResolvedValue({ id: 'acc-1', userId: 'user-1', providerId: 'hetzner', credentials: {} });
    items.createQueryBuilder.mockReturnValue(queryBuilder({ many: [{ id: 'item-1', providerReference: '42' }] }));
    getServerInfo.mockRejectedValue(new Error('404'));

    await expect(
      service.update('user-1', 'acc-1', { credentials: { HETZNER_API_TOKEN: 'other-project' } }, { isAdmin: false }),
    ).rejects.toMatchObject({ response: expect.objectContaining({ code: 'project_mismatch' }) });
    expect(accounts.update).not.toHaveBeenCalled();
  });

  it('blocks deleting accounts with running services', async () => {
    accounts.findOne.mockResolvedValue({ id: 'acc-1', userId: 'user-1', providerId: 'hetzner', credentials: {} });
    query.mockResolvedValueOnce([{ account_id: 'acc-1', count: '2' }]);

    await expect(service.delete('user-1', 'acc-1', { isAdmin: false })).rejects.toBeInstanceOf(ConflictException);
    expect(accounts.delete).not.toHaveBeenCalled();
  });

  it('marks an account invalid and notifies once when the provider rejects it', async () => {
    accounts.findOne.mockResolvedValue({
      id: 'acc-1',
      userId: 'user-1',
      name: 'A',
      providerId: 'hetzner',
      credentials: { HETZNER_API_TOKEN: 't' },
      status: 'valid',
      isActive: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    verifyCredentials.mockResolvedValue({ valid: false, error: 'credentials_rejected' });

    await service.verify('user-1', 'acc-1', { isAdmin: false });

    expect(accounts.update).toHaveBeenCalledWith({ id: 'acc-1' }, expect.objectContaining({ status: 'invalid' }));
    expect(publish).toHaveBeenCalledWith('customer_cloud_account.verification_failed', expect.any(Object), 'user-1');
    expect(credentialsRejected).toHaveBeenCalledTimes(1);
  });

  it('validates the order account (owner, state, provider, service type)', async () => {
    const base = { id: 'acc-1', userId: 'user-1', providerId: 'hetzner', isActive: true, status: 'valid' };
    const params = { userId: 'user-1', accountId: 'acc-1', serviceTypeId: 'st-1', allowedProviders: ['hetzner'] };

    accounts.findOne.mockResolvedValueOnce(null);
    await expect(service.resolveForOrder(params)).rejects.toBeInstanceOf(BadRequestException);

    accounts.findOne.mockResolvedValueOnce({ ...base, isActive: false });
    await expect(service.resolveForOrder(params)).rejects.toBeInstanceOf(BadRequestException);

    accounts.findOne.mockResolvedValueOnce({ ...base, status: 'invalid' });
    await expect(service.resolveForOrder(params)).rejects.toBeInstanceOf(BadRequestException);

    accounts.findOne.mockResolvedValueOnce(base);
    await expect(service.resolveForOrder({ ...params, allowedProviders: ['digital-ocean'] })).rejects.toBeInstanceOf(
      BadRequestException,
    );

    accounts.findOne.mockResolvedValueOnce(base);
    links.count.mockResolvedValueOnce(0);
    await expect(service.resolveForOrder(params)).rejects.toBeInstanceOf(BadRequestException);

    accounts.findOne.mockResolvedValueOnce(base);
    await expect(service.resolveForOrder(params)).resolves.toMatchObject({ id: 'acc-1' });
    expect(accounts.findOne).toHaveBeenLastCalledWith({
      where: { id: 'acc-1', tenantId: 'default', userId: 'user-1' },
    });
  });

  describe('lock by staff', () => {
    const audits = () => log.mock.calls.map(([entry]) => entry.process);
    const events = () => publish.mock.calls.map(([type]) => type);
    const owner = { userId: 'user-1', isAdmin: false };
    const given = (overrides: object) =>
      accounts['findOne'].mockImplementation(async () => ({
        id: 'acc-1',
        tenantId: 'default',
        userId: 'user-1',
        name: 'A',
        providerId: 'hetzner',
        credentials: { HETZNER_API_TOKEN: 't' },
        status: 'valid',
        lockedAt: null,
        createdAt: new Date(),
        updatedAt: new Date(),
        ...overrides,
      }));

    it.each([true, false])('locks once and tells the customer once (customer had it active: %s)', async (isActive) => {
      given({ isActive });
      await service.setActiveAsAdmin('acc-1', false, 'admin-1');

      expect(accounts['update']).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'acc-1', tenantId: 'default', lockedAt: IsNull() }),
        { isActive: false, lockedAt: expect.any(Date), lockedByUserId: 'admin-1' },
      );
      expect(events()).toEqual(['customer_cloud_account.locked']);
      expect(audits()).toEqual(['customer_cloud_account.lock']);
      expect(lockChanged).toHaveBeenCalledTimes(1);

      accounts['update'].mockResolvedValue({ affected: 0 });
      await service.setActiveAsAdmin('acc-1', false, 'admin-2');
      expect(events()).toHaveLength(1);
      expect(lockChanged).toHaveBeenCalledTimes(1);
    });

    it('unlocks, activates and tells the customer', async () => {
      given({ isActive: false, lockedAt: new Date() });
      await service.setActiveAsAdmin('acc-1', true, 'admin-1');

      expect(accounts['update']).toHaveBeenCalledWith(expect.objectContaining({ lockedAt: Not(IsNull()) }), {
        isActive: true,
        lockedAt: null,
        lockedByUserId: null,
      });
      expect(events()).toEqual(['customer_cloud_account.unlocked']);
      expect(audits()).toEqual(['customer_cloud_account.unlock']);
      expect(lockChanged).toHaveBeenCalledTimes(1);
    });

    it('activates an account the customer deactivated without a notice', async () => {
      given({ isActive: false });
      accounts['update'].mockResolvedValueOnce({ affected: 0 });
      await service.setActiveAsAdmin('acc-1', true, 'admin-1');

      expect(accounts['update']).toHaveBeenLastCalledWith(expect.objectContaining({ lockedAt: IsNull() }), {
        isActive: true,
      });
      expect(events()).toEqual(['customer_cloud_account.updated']);
      expect(lockChanged).not.toHaveBeenCalled();
    });

    it('cannot be lifted, or undone by deleting, by the customer', async () => {
      given({ isActive: false, lockedAt: new Date() });

      const locked = { status: 403, response: expect.objectContaining({ code: 'customer_account_locked' }) };

      await expect(service.update('user-1', 'acc-1', { isActive: true }, owner)).rejects.toMatchObject(locked);
      await expect(service.delete('user-1', 'acc-1', owner)).rejects.toMatchObject(locked);
      expect(accounts['update']).not.toHaveBeenCalled();
      expect(accounts['delete']).not.toHaveBeenCalled();
    });

    it('wins over an activation or deletion at the same moment', async () => {
      given({ isActive: false });
      accounts['update'].mockResolvedValue({ affected: 0 });
      accounts['delete'].mockResolvedValue({ affected: 0 });

      await expect(service.update('user-1', 'acc-1', { isActive: true }, owner)).rejects.toMatchObject({ status: 403 });
      await expect(service.delete('user-1', 'acc-1', owner)).rejects.toMatchObject({ status: 403 });
      expect(accounts['delete']).toHaveBeenCalledWith(expect.objectContaining({ lockedAt: IsNull() }));
      expect(events()).toEqual([]);
    });

    it('leaves the lock alone when the customer renames the account', async () => {
      given({ isActive: false, lockedAt: new Date() });

      await expect(service.update('user-1', 'acc-1', { name: 'Renamed' }, owner)).resolves.toMatchObject({
        isActive: false,
        lockedAt: expect.any(String),
      });
      expect(accounts['update']).toHaveBeenCalledWith(expect.anything(), { name: 'Renamed' });
    });
  });
});
