import type { AssistantConfigurationProvider } from '@forepath/agenstra/backend/util-contributor-host';
import { resolvePlatformSecurityPolicy } from '@forepath/agenstra/shared/util-opencode-config';

import { AssistantConfigurationsService } from './assistant-configurations.service';

const policy = (host: string) =>
  resolvePlatformSecurityPolicy([{ source: 'global', overlay: { egress: { mode: 'enforce', deny_hosts: [host] } } }]);
const createProvider = (type: string): jest.Mocked<AssistantConfigurationProvider> =>
  ({
    getType: () => type,
    syncTables: [`${type}_targets`],
    buildPlatformPolicy: jest.fn(async () => policy(`${type}.example`)),
    buildCreationPlatformPolicy: jest.fn(async () => policy(`new.${type}.example`)),
    synchronize: jest.fn(),
    markPending: jest.fn(async () => undefined),
    forget: jest.fn(async () => undefined),
  }) as unknown as jest.Mocked<AssistantConfigurationProvider>;

describe('AssistantConfigurationsService', () => {
  const environments = { getClientAgent: jest.fn(async () => ({ agentType: 'beta' })) };
  let service: AssistantConfigurationsService;
  let acme: jest.Mocked<AssistantConfigurationProvider>;
  let beta: jest.Mocked<AssistantConfigurationProvider>;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new AssistantConfigurationsService(environments as never);
    acme = createProvider('acme');
    beta = createProvider('beta');
  });

  it('allows everything that the defaults allow when no assistant is installed', async () => {
    const defaults = resolvePlatformSecurityPolicy([]);

    await expect(service.buildPlatformPolicy('c', 'a')).resolves.toEqual(defaults);
    await expect(service.buildCreationPlatformPolicy('c')).resolves.toEqual(defaults);
    await expect(service.markPending('c', 'a')).resolves.toBeUndefined();
    await expect(service.forget('c', 'a')).resolves.toBeUndefined();
    expect(() => service.synchronize('c', 'a')).not.toThrow();
    expect(service.listSyncTables()).toEqual([]);
  });

  it('needs no question to the agent manager with one assistant', async () => {
    service.register(acme);

    await expect(service.buildPlatformPolicy('c', 'a')).resolves.toEqual(policy('acme.example'));
    await expect(service.buildCreationPlatformPolicy('c')).resolves.toEqual(policy('new.acme.example'));
    service.synchronize('c', 'a');
    await service.markPending('c', 'a');
    await service.forget('c', 'a');

    for (const method of [acme.synchronize, acme.markPending, acme.forget]) {
      expect(method).toHaveBeenCalledWith('c', 'a');
    }

    expect(environments.getClientAgent).not.toHaveBeenCalled();
  });

  it('asks the assistant of the environment when there are several', async () => {
    service.register(acme);
    service.register(beta);

    await expect(service.buildPlatformPolicy('c', 'a')).resolves.toEqual(policy('beta.example'));
    await expect(service.buildCreationPlatformPolicy('c', 'beta')).resolves.toEqual(policy('new.beta.example'));
    await expect(service.buildCreationPlatformPolicy('c')).resolves.toEqual(policy('new.acme.example'));
    await service.markPending('c', 'a');
    service.synchronize('c', 'a');
    await new Promise(setImmediate);

    for (const method of ['markPending', 'synchronize'] as const) {
      expect(beta[method]).toHaveBeenCalledWith('c', 'a');
      expect(acme[method]).not.toHaveBeenCalled();
    }

    expect(service.listSyncTables()).toEqual(['acme_targets', 'beta_targets']);
  });

  it('tells every assistant when an environment is gone', async () => {
    service.register(acme);
    service.register(beta);
    await service.forget('c', 'a');

    expect(acme.forget).toHaveBeenCalledWith('c', 'a');
    expect(beta.forget).toHaveBeenCalledWith('c', 'a');
    expect(environments.getClientAgent).not.toHaveBeenCalled();
  });

  it('ignores that an environment cannot be reached while it is synchronized', async () => {
    service.register(acme);
    service.register(beta);
    environments.getClientAgent.mockRejectedValueOnce(new Error('down'));
    service.synchronize('c', 'a');
    await new Promise(setImmediate);

    expect(beta.synchronize).not.toHaveBeenCalled();
  });
});
