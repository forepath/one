import { WAITING_MESSAGES } from '../../constants/app-store-swarm-operations.constants';

import { AppStoreSwarmProgressService } from './app-store-swarm-progress.service';

describe('AppStoreSwarmProgressService', () => {
  const setup = (kind = 'install') => {
    const operations = { saveLeased: jest.fn() };
    const changes = { keepNames: jest.fn() };
    const operation = { kind, status: 'queued', progress: { base: 1 } };

    return {
      operations,
      changes,
      operation: operation as never,
      work: { operation } as never,
      progress: new AppStoreSwarmProgressService(operations as never, changes as never),
      /** What was saved of the operation and of the installation. */
      saved: () => operations.saveLeased.mock.calls.at(-1)?.slice(2),
    };
  };

  it('keeps what is known when a phase begins', async () => {
    const { operation, progress, saved } = setup();

    await progress.enter(operation, 'deploying', { revision: 2 }, { status: 'installing' });

    expect(operation).toMatchObject({ status: 'running' });
    expect(saved()).toEqual([
      { progress: { base: 1, revision: 2, phase: 'deploying', since: expect.any(String) } },
      { status: 'installing' },
    ]);
  });

  it('says what it waits for', async () => {
    const install = setup();
    const removal = setup('uninstall');

    await expect(install.progress.wait(install.work, 'waiting_swarm')).resolves.toBe('wait');
    await removal.progress.wait(removal.work, null, 'The network is in use.');

    expect(install.saved()?.[1]).toEqual({
      status: 'waiting',
      statusCode: 'waiting_swarm',
      statusMessage: WAITING_MESSAGES.waiting_swarm,
    });
    expect(removal.saved()?.[1]).toEqual({
      status: 'removing',
      statusCode: null,
      statusMessage: 'The network is in use.',
    });
  });

  it('shows how many containers run', async () => {
    const { progress, saved, work } = setup('update');

    await progress.show(work, { running: 1, wanted: 2 } as never);
    expect(saved()?.[1]).toMatchObject({ status: 'updating', runningCount: 1, containerCount: 2 });
    await progress.show(work);
    expect(saved()?.[1]).not.toHaveProperty('runningCount');
  });

  it('keeps no secrets with a finished operation', async () => {
    const { operation, progress, saved } = setup();

    await progress.finish(operation);
    expect(saved()?.[0]).toMatchObject({ status: 'succeeded', planned: null, error: null, errorCode: null });
    await progress.finish(operation, { code: 'step_failed', message: 'x'.repeat(2000) });
    expect(saved()?.[0]).toMatchObject({ status: 'failed', planned: null, errorCode: 'step_failed' });
    expect((saved()?.[0] as { error: string }).error).toHaveLength(1500);
  });

  it('gives names of earlier versions back', async () => {
    const { changes, progress } = setup();
    const bindings = { http: { web: { enabled: true, fqdn: 'a.de' } } };

    await progress.keepNames({ id: 'app', webServer: null, bindings } as never);
    expect(changes.keepNames).not.toHaveBeenCalled();
    await progress.keepNames({
      id: 'app',
      webServer: { itemId: 'item' },
      bindings,
      routes: [{ fqdn: 'a.de' }, { fqdn: 'b.de' }],
    } as never);
    expect(changes.keepNames).toHaveBeenCalledWith('app', { itemId: 'item', fqdns: ['a.de', 'b.de'] });
  });
});
