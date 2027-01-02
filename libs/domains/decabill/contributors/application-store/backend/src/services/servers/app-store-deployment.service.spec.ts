import { AppStoreDeploymentService } from './app-store-deployment.service';

describe('AppStoreDeploymentService', () => {
  const service = { subscription: { id: 'sub' }, item: { id: 'item' }, ownerUserId: 'owner' };
  const steps = [
    { name: 'dump', phase: 'before', service: 'web', command: ['dump'] },
    { name: 'migrate', phase: 'after', service: 'web', command: ['migrate'] },
  ];
  const installation = (more: object = {}) =>
    ({
      id: 'app',
      name: 'one',
      project: 'as-one',
      role: 'app',
      app: 'shop',
      version: '1.0.0',
      repositoryId: 'repo',
      subscriptionId: 'sub',
      subscriptionItemId: 'item',
      lastDeployedAt: new Date(0),
      composeYaml: 'former',
      envFile: '',
      values: { SECRET: 'x' },
      bindings: { http: {}, ports: {}, networks: [] },
      ...more,
    }) as never;
  const operation = (kind: string, params: object = {}) =>
    ({ id: 'op', kind, params, actorUserId: 'user', asAdmin: false }) as never;
  const setup = (template: object = {}) => {
    const calls: string[] = [];
    const installations = {
      updateStatus: jest.fn(),
      findById: jest.fn(async () => null),
      findByItemAndName: jest.fn(async (): Promise<object | null> => null),
      save: jest.fn(),
    };
    const exec = jest.fn(async (_target: string, script: string) => {
      calls.push(script.includes('migrate') ? 'after' : script.includes('dump') ? 'before' : 'script');

      return { code: 0, stdout: '', stderr: '' };
    });
    const projects = {
      deployOwned: jest.fn(async () => void calls.push('deploy')),
      isLeftOver: jest.fn(async () => false),
    };
    const events = { installation: jest.fn() };
    const reports = { audit: jest.fn() };
    const catalog = {
      requireVersion: async (_repository: string, _app: string, version: string) => ({
        version,
        installable: true,
        composeYaml: 'new',
        manifest: { appVersion: version, requires: { host: [] }, updates: { steps } },
        ...template,
      }),
      listApps: async () => [],
    };
    const planned = { values: { SECRET: 'x' }, outputs: [], composeYaml: 'services: {}\n', env: '' };
    const deployment = new AppStoreDeploymentService(
      installations as never,
      {} as never,
      { assertService: async () => service } as never,
      catalog as never,
      { plan: async () => planned, owner: (ref: string) => ({ ref }), projectName: (name: string) => name } as never,
      events as never,
      reports as never,
      { hosts: { getTarget: async () => 'target', exec }, projects } as never,
      {
        requireCompose: jest.fn(),
        checkHost: jest.fn(),
        waitForContainers: async () => ({ healthy: true, running: 1, total: 1, message: '' }),
      } as never,
      { applyDns: jest.fn(), applyFirewall: jest.fn() } as never,
    );

    return { calls, installations, projects, events, reports, deployment };
  };

  it('updates with its steps around the deployment', async () => {
    const { calls, deployment, events, installations } = setup();

    await deployment.deploy(installation(), operation('update', { targetVersion: '1.1.0' }), []);

    expect(calls).toEqual(['before', 'deploy', 'after']);
    expect(installations.save).toHaveBeenCalledWith(
      expect.objectContaining({ version: '1.1.0', previousVersion: '1.0.0', previousComposeYaml: 'former' }),
    );
    expect(events.installation).toHaveBeenCalledWith('app_installation.updated', expect.anything(), {
      operation: 'update',
      previousVersion: '1.0.0',
    });
  });

  it('runs no steps when nothing but the settings changes', async () => {
    const { calls, deployment, installations } = setup();

    await deployment.deploy(installation(), operation('reconfigure'), []);

    expect(calls).toEqual(['deploy']);
    expect(installations.save.mock.calls[0][0]).not.toHaveProperty('previousVersion');
  });

  it('restores the version before when an update cannot be deployed', async () => {
    const { deployment, installations, projects } = setup();

    projects.deployOwned.mockRejectedValueOnce(new Error('no space'));

    await expect(
      deployment.deploy(installation(), operation('update', { targetVersion: '1.1.0' }), []),
    ).rejects.toThrow('The update failed and 1.0.0 was restored: no space');
    expect(projects.deployOwned).toHaveBeenLastCalledWith(
      'target',
      { ref: 'app' },
      { name: 'as-one', composeYaml: 'former', env: '' },
    );
    expect(installations.save).not.toHaveBeenCalled();
  });

  it('refuses templates that are gone or did not pass the check', async () => {
    await expect(
      setup().deployment.deploy(installation({ repositoryId: null }), operation('install'), []),
    ).rejects.toThrow('The template repository was removed');
    await expect(
      setup({ installable: false }).deployment.deploy(installation(), operation('install'), []),
    ).rejects.toThrow('did not pass the policy check');
  });

  it('needs the shared ingress only once', async () => {
    const { deployment, installations } = setup();

    installations.findByItemAndName.mockResolvedValue({ status: 'running' });
    await expect(deployment.ensureIngress(service as never, operation('install'), [])).resolves.toBeUndefined();

    installations.findByItemAndName.mockResolvedValue(null);
    await expect(deployment.ensureIngress(service as never, operation('install'), [])).rejects.toThrow(
      'No ingress template',
    );
  });
});
