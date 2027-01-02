import { registerProviderKind } from '@forepath/decabill/backend/util-contributor-host';

import { ProvisioningStatus } from '../entities/subscription-item.entity';

import { CustomerServicesService, MAX_SERVICE_LIST_LIMIT, SERVICE_STATE_MAX_AGE_MS } from './customer-services.service';

const item = (id: string, extra: Record<string, unknown> = {}) => ({
  id,
  subscriptionId: `sub-${id}`,
  provisioningStatus: ProvisioningStatus.ACTIVE,
  providerReference: `ref-${id}`,
  configSnapshot: { provider: 'hetzner' },
  serverInfoSnapshot: { status: 'running', publicIp: '192.0.2.1', metadata: { secret: 'x' } },
  subscription: { number: 'S-1', plan: { name: 'Starter' } },
  ...extra,
});

describe('CustomerServicesService', () => {
  const ids = ['a', 'b', 'c', 'd', 'e', 'f', 'g'];
  const items = { findServiceIdsOfUser: jest.fn(), findServicesByIds: jest.fn() };
  const servers = { refreshServerInfoSnapshot: jest.fn() };
  let service: CustomerServicesService;

  beforeAll(() => registerProviderKind('services-test-registrar', 'domain'));

  beforeEach(() => {
    jest.resetAllMocks();
    items.findServiceIdsOfUser.mockResolvedValue(ids);
    // Reversed: the service must restore the sorted order.
    items.findServicesByIds.mockImplementation(async (_user: string, page: string[]) =>
      [...page].reverse().map((id) => item(id)),
    );
    servers.refreshServerInfoSnapshot.mockResolvedValue(undefined);
    service = new CustomerServicesService(items as never, servers as never);
  });

  afterEach(() => jest.useRealTimers());

  it('returns five services per page in order, of the asking user only', async () => {
    const page = await service.list('user-1');

    expect(page.items.map((row) => row.itemId)).toEqual(['a', 'b', 'c', 'd', 'e']);
    expect(page).toMatchObject({ total: 7, limit: 5, offset: 0 });
    expect(items.findServiceIdsOfUser).toHaveBeenCalledWith('user-1');
    expect(items.findServicesByIds).toHaveBeenCalledWith('user-1', ['a', 'b', 'c', 'd', 'e']);
  });

  it('opens the page of the given service and falls back for unknown ones', async () => {
    expect((await service.list('user-1', { aroundItemId: 'f' })).offset).toBe(5);
    expect((await service.list('user-1', { aroundItemId: 'other', offset: 5 })).offset).toBe(5);
  });

  it('clamps offsets past the end and odd limits', async () => {
    expect((await service.list('user-1', { offset: 50 })).offset).toBe(5);
    expect((await service.list('user-1', { offset: -3 })).offset).toBe(0);
    expect((await service.list('user-1', { limit: 1000 })).limit).toBe(MAX_SERVICE_LIST_LIMIT);
    expect((await service.list('user-1', { limit: 0 })).limit).toBe(1);
  });

  it('returns names and the stored state without other server data', async () => {
    items.findServiceIdsOfUser.mockResolvedValue(['a']);
    items.findServicesByIds.mockResolvedValue([item('a', { displayName: ' Shop ' })]);

    expect((await service.list('user-1')).items).toEqual([
      {
        itemId: 'a',
        subscriptionId: 'sub-a',
        displayName: 'Shop',
        defaultName: 'Starter',
        serviceKind: 'server',
        provisioningStatus: 'active',
        hasDetailPage: true,
        suspended: false,
        serverInfo: { status: 'running', metadata: { provider: 'hetzner' } },
      },
    ]);
  });

  it('does not treat the domain of a domain service as an alias and asks no provider for it', async () => {
    items.findServiceIdsOfUser.mockResolvedValue(['a']);
    items.findServicesByIds.mockResolvedValue([
      item('a', {
        displayName: 'example.com',
        configSnapshot: { provider: 'services-test-registrar', domain: 'example.com' },
      }),
    ]);

    expect((await service.list('user-1')).items[0]).toMatchObject({
      displayName: null,
      defaultName: 'example.com',
      serviceKind: 'domain',
      serverInfo: null,
    });
    expect(servers.refreshServerInfoSnapshot).not.toHaveBeenCalled();
  });

  it('refreshes states in the background, once per interval, and survives provider errors', async () => {
    jest.useFakeTimers();
    items.findServiceIdsOfUser.mockResolvedValue(['a']);
    servers.refreshServerInfoSnapshot.mockReturnValueOnce(new Promise(() => undefined));

    await service.list('user-1');
    await service.list('user-1');
    expect(servers.refreshServerInfoSnapshot).toHaveBeenCalledTimes(1);

    servers.refreshServerInfoSnapshot.mockRejectedValueOnce(new Error('provider down'));
    jest.advanceTimersByTime(SERVICE_STATE_MAX_AGE_MS + 1);
    await expect(service.list('user-1')).resolves.toMatchObject({ total: 1 });
    expect(servers.refreshServerInfoSnapshot).toHaveBeenCalledTimes(2);
  });

  it('handles customers without services', async () => {
    items.findServiceIdsOfUser.mockResolvedValue([]);
    items.findServicesByIds.mockResolvedValue([]);

    expect(await service.list('user-1', { offset: 10 })).toEqual({ items: [], total: 0, limit: 5, offset: 0 });
  });
});
