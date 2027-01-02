import { SwarmChangeConflict } from '../../utils/swarms/swarm-change-conflict.utils';

import { AppStoreSwarmRequestsService } from './app-store-swarm-requests.service';

describe('AppStoreSwarmRequestsService', () => {
  const installation = { id: 'app', swarmId: 'swarm', repositoryId: 'repo', app: 'shop' } as never;
  const setup = (template: object = {}, role = 'app') => {
    const operations = { findOpenByInstallation: jest.fn(async (): Promise<object | null> => null) };
    const changes = { begin: jest.fn(async () => undefined) };
    const runner = { kick: jest.fn() };
    const swarms = { previewOwned: jest.fn(async (): Promise<object[]> => []) };
    const requests = new AppStoreSwarmRequestsService(
      {
        context: async () => ({ swarm: { id: 'swarm' } }),
        assertChangeable: jest.fn(),
        scope: async () => ({ installations: [{ name: 'taken' }] }),
        entryService: async () => null,
      } as never,
      { findById: async () => installation } as never,
      operations as never,
      changes as never,
      {
        requireVersion: async () => ({
          version: '1.0.0',
          installable: true,
          lint: null,
          manifest: { targets: ['swarm'] },
          composeYaml: 'server',
          composeSwarmYaml: 'swarm',
          ...template,
        }),
        getApp: async () => ({ role, repositoryName: 'official' }),
      } as never,
      { owner: (ref: string) => ({ ref }) } as never,
      runner as never,
      { toDtos: async () => [{ id: 'app' }] } as never,
      { swarms } as never,
    );

    return { operations, changes, runner, swarms, requests };
  };
  const dto = (name?: string) => ({ repositoryId: 'repo', app: 'shop', version: '1.0.0', name }) as never;
  const actor = { userId: 'user' };

  it('checks a new application before anything is planned', async () => {
    const { requests } = setup();

    await expect(requests.newInstallation('swarm', dto(' one '), actor)).resolves.toMatchObject({
      name: 'one',
      repositoryName: 'official',
      template: { composeYaml: 'swarm' },
    });
    await expect(requests.newInstallation('swarm', dto('ingress'), actor)).rejects.toThrow('reserved');
    await expect(requests.newInstallation('swarm', dto('taken'), actor)).rejects.toThrow('already installed');
    await expect(setup({ installable: false }).requests.newInstallation('swarm', dto('one'), actor)).rejects.toThrow(
      'policy check',
    );
    await expect(
      setup({ manifest: { targets: ['server'] } }).requests.newInstallation('swarm', dto('one'), actor),
    ).rejects.toThrow('cannot run in a swarm');
    await expect(setup({}, 'ingress').requests.newInstallation('swarm', dto('one'), actor)).rejects.toThrow(
      'by the store itself',
    );
  });

  it('takes the place only of an operation that waits', async () => {
    const { operations, requests } = setup();
    const open = (status: string, kind: string, progress: object = {}) =>
      operations.findOpenByInstallation.mockResolvedValue({ status, kind, progress });

    await expect(requests.openOperation(installation, ['install'])).resolves.toBeNull();
    open('waiting', 'install');
    await expect(requests.openOperation(installation, ['install'])).resolves.toMatchObject({ kind: 'install' });
    open('running', 'install');
    await expect(requests.openOperation(installation, ['install'])).rejects.toThrow('in progress');
    open('running', 'update', { phase: 'settling' });
    await expect(requests.openOperation(installation, [], ['update'])).resolves.toMatchObject({ kind: 'update' });
  });

  it('saves a request and starts at once', async () => {
    const { changes, requests, runner } = setup();

    await expect(
      requests.start({ id: 'app', swarmId: 'swarm' }, 'update', {}, actor, { progress: { volumes: undefined } }),
    ).resolves.toEqual({ id: 'app' });
    expect(changes.begin).toHaveBeenCalledWith({
      swarmId: 'swarm',
      installationId: 'app',
      patch: { status: 'updating', statusCode: null, statusMessage: null },
      operation: { kind: 'update', params: {}, progress: {}, actorUserId: 'user', asAdmin: false },
    });
    expect(runner.kick).toHaveBeenCalledTimes(1);

    changes.begin.mockRejectedValue(new SwarmChangeConflict('busy'));
    await expect(requests.start({ id: 'app', swarmId: 'swarm' }, 'redeploy', {}, actor, {})).rejects.toThrow(
      'in progress',
    );
    expect(runner.kick).toHaveBeenCalledTimes(1);
  });

  it('asks about local data before anything is saved', async () => {
    const { requests, swarms } = setup();
    const planned = { composeYaml: 'a', env: 'b' } as never;
    const ask = () => requests.assertAnswered('swarm', { id: 'app', project: 'as-one' }, planned, undefined, actor);

    await expect(ask()).resolves.toBeUndefined();
    swarms.previewOwned.mockResolvedValue([{ key: 'data', question: 'renamed' }]);
    await expect(ask()).rejects.toMatchObject({
      response: { volumes: [{ key: 'data', question: 'renamed' }] },
    });
  });

  it('hides applications of other swarms', async () => {
    const { requests } = setup();

    await expect(requests.require('swarm', 'app')).resolves.toBe(installation);
    await expect(requests.require('other', 'app')).rejects.toThrow('Installation not found');
    await expect(requests.templateOf({ repositoryId: null } as never, '1.0.0')).rejects.toThrow('was removed');
  });
});
