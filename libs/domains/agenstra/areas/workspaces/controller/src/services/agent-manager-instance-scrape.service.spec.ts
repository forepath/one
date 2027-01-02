const shouldRunApiHttp = jest.fn(() => true);

jest.mock('@forepath/shared/backend/util-queue', () => ({
  shouldRunApiHttp,
}));

jest.mock('@forepath/identity/backend', () => ({ OidcClientCredentialsService: class {} }));

jest.mock('../utils/client-access-token.utils', () => ({
  requestClientAccessToken: jest.fn(async () => 'token'),
}));

jest.mock('../utils/client-authorization-header.utils', () => ({
  createClientAuthorizationHeader: jest.fn(async (_client: unknown, getToken: () => Promise<string>) =>
    getToken().then((token) => `Bearer ${token}`),
  ),
}));

jest.mock('@forepath/shared/backend', () => ({
  MISSED_CHECKS_UNTIL_UNREACHABLE: 3,
  resolveUpdateState: jest.fn(() => 'up_to_date'),
  UpdatesRedisStore: class UpdatesRedisStore {},
}));

jest.mock('../repositories/clients.repository', () => ({
  ClientsRepository: class ClientsRepository {},
}));

jest.mock('../utils/client-endpoint-security.utils', () => ({
  getClientEndpointTlsPolicy: jest.fn(() => ({ rejectUnauthorized: true })),
  validateClientEndpointWithDnsOrThrow: jest.fn(async () => undefined),
}));

jest.mock('../utils/client-proxy-request-headers.utils', () => ({
  buildClientProxyRequestHeaders: jest.fn((_headers: unknown, Authorization: string) => ({ Authorization })),
}));

const axiosGet = jest.fn();

jest.mock('axios', () => ({
  __esModule: true,
  default: { get: (...args: unknown[]) => axiosGet(...args) },
}));

import { resolveUpdateState } from '@forepath/shared/backend';

import { AgentManagerInstanceScrapeService } from './agent-manager-instance-scrape.service';

describe('AgentManagerInstanceScrapeService', () => {
  const client = { id: 'c1', name: 'Development', endpoint: 'http://manager:3000/' };
  const status = {
    instanceId: 'agent-manager:api:abc',
    serviceName: 'agent-manager',
    role: 'api',
    hostname: 'abc',
    installedVersion: '2.22.0',
    dependencies: {
      redis: 'not_applicable',
      queue: 'not_applicable',
      database: 'healthy',
      opensearch: 'not_applicable',
    },
    waitingLines: [{ name: 'chats', waiting: 1, oldestWaitingSince: '2027-01-01T00:00:00.000Z' }],
  };
  const clientsRepository = { listPage: jest.fn(), getById: jest.fn(async () => client) };
  const store = {
    getRelease: jest.fn(async () => ({ tagName: 'v2.22.0' })),
    getInstance: jest.fn(),
    listInstances: jest.fn(),
    removeInstance: jest.fn(),
    upsertInstance: jest.fn(),
  };
  let service: AgentManagerInstanceScrapeService;

  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers({ now: Date.parse('2027-01-01T12:00:00.000Z') });
    shouldRunApiHttp.mockReturnValue(true);
    clientsRepository.listPage.mockResolvedValue([client]);
    store.listInstances.mockResolvedValue([]);
    service = new AgentManagerInstanceScrapeService(clientsRepository as never, store as never, {} as never);
  });

  afterEach(() => {
    service.onModuleDestroy();
    jest.useRealTimers();
  });

  it('does not ask in workers and schedulers', () => {
    shouldRunApiHttp.mockReturnValue(false);
    service.onModuleInit();

    expect(clientsRepository.listPage).not.toHaveBeenCalled();
  });

  it('asks at the start and every minute, also after a failure', async () => {
    clientsRepository.listPage.mockRejectedValueOnce(new Error('no database'));
    service.onModuleInit();
    await jest.advanceTimersByTimeAsync(60_000);

    expect(clientsRepository.listPage).toHaveBeenCalledTimes(2);
  });

  it('keeps the answer under the workspace, with its name and what waits there', async () => {
    axiosGet.mockResolvedValue({ status: 200, data: status });
    await service.refreshRemoteInstances();

    expect(axiosGet).toHaveBeenCalledWith(
      'http://manager:3000/api/instance-status',
      expect.objectContaining({ headers: { Authorization: 'Bearer token' } }),
    );
    expect(resolveUpdateState).toHaveBeenCalledWith('2.22.0', 'v2.22.0');
    expect(store.upsertInstance).toHaveBeenCalledWith({
      ...status,
      instanceId: 'agent-manager:c1',
      label: 'Development',
      updateState: 'up_to_date',
      lastHeartbeatAt: '2027-01-01T12:00:00.000Z',
      checkedAt: '2027-01-01T12:00:00.000Z',
      missedChecks: 0,
    });
  });

  it('keeps a manager that does not answer, and counts one failure per round', async () => {
    const known = {
      ...status,
      instanceId: 'agent-manager:c1',
      lastHeartbeatAt: '2027-01-01T11:58:00.000Z',
      missedChecks: 1,
      missedSince: '2027-01-01T11:59:00.000Z',
      checkedAt: '2027-01-01T11:59:00.000Z',
      state: 'online',
      unreachableSince: null,
    };

    axiosGet.mockRejectedValue(new Error('connect ECONNREFUSED'));
    store.listInstances.mockResolvedValue([known]);
    await service.refreshRemoteInstances();

    const [saved] = store.upsertInstance.mock.calls[0];

    expect(saved).toMatchObject({
      installedVersion: '2.22.0',
      lastHeartbeatAt: '2027-01-01T11:58:00.000Z',
      missedChecks: 2,
      missedSince: '2027-01-01T11:59:00.000Z',
      checkedAt: '2027-01-01T12:00:00.000Z',
      problem: 'connect ECONNREFUSED',
    });
    expect(saved).not.toHaveProperty('state');
    expect(saved).not.toHaveProperty('waitingLines');

    store.listInstances.mockResolvedValue([{ ...known, ...saved }]);
    await service.refreshRemoteInstances();
    expect(store.upsertInstance.mock.calls[1][0]).toMatchObject({ missedChecks: 2 });
  });

  it('tells an old version and a refused sign-in apart from no answer', async () => {
    axiosGet.mockResolvedValueOnce({ status: 404 }).mockResolvedValueOnce({ status: 401 });
    await service.refreshRemoteInstances();
    await service.refreshRemoteInstances();
    axiosGet.mockResolvedValueOnce({ status: 502 });
    await service.refreshRemoteInstances();

    const saved = store.upsertInstance.mock.calls.map(([record]) => record);

    expect(saved[0]).toMatchObject({ missedChecks: 0, reportsState: false });
    expect(saved[1]).toMatchObject({ missedChecks: 0, problem: 'It refuses the sign-in (HTTP 401)' });
    expect(saved[2]).toMatchObject({ missedChecks: 1, problem: 'HTTP 502', lastHeartbeatAt: '' });
  });

  it('forgets a manager whose workspace is gone, but not other services', async () => {
    clientsRepository.listPage.mockResolvedValue([]);
    store.listInstances.mockResolvedValue([
      { instanceId: 'agent-manager:old', missedChecks: 0 },
      { instanceId: 'agent-controller:worker:x' },
    ]);
    await service.refreshRemoteInstances();

    expect(store.removeInstance.mock.calls).toEqual([['agent-manager:old']]);
  });

  describe('reachability', () => {
    const ping = jest.fn();

    it('uses the state that the other pages show', async () => {
      store.getInstance.mockResolvedValue({ state: 'limited', checkedAt: '2027-01-01T11:59:30.000Z' });

      await expect(service.reachability('c1', ping)).resolves.toEqual({
        reachable: true,
        checkedAt: '2027-01-01T11:59:30.000Z',
      });
      expect(ping).not.toHaveBeenCalled();
    });

    it('asks itself without a good state, and updates it when the manager is back', async () => {
      ping.mockResolvedValue({ reachable: true, checkedAt: 'now' });
      store.getInstance.mockResolvedValue(null);
      await service.reachability('c1', ping);
      expect(store.upsertInstance).not.toHaveBeenCalled();

      axiosGet.mockResolvedValue({ status: 200, data: status });
      store.getInstance.mockResolvedValue({ state: 'unreachable', missedChecks: 3 });
      await expect(service.reachability('c1', ping)).resolves.toMatchObject({ reachable: true });
      expect(store.upsertInstance).toHaveBeenCalledWith(expect.objectContaining({ missedChecks: 0 }));
    });
  });
});
