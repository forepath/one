import { AppStoreHostChecksService } from './app-store-host-checks.service';

const installation = (bindings: object, more: object = {}) =>
  ({
    id: 'app',
    name: 'one',
    project: 'as-one',
    status: 'running',
    composeYaml: 'services: {}\n',
    bindings: { ports: {}, networks: [], ...bindings },
    ...more,
  }) as never;

describe('AppStoreHostChecksService', () => {
  const setup = (...answers: Array<{ code?: number; stdout?: string }>) => {
    const exec = jest.fn(async () => ({ code: 0, stdout: '', stderr: '', ...answers.shift() }));
    const installations = { updateStatus: jest.fn() };
    const events = { installation: jest.fn() };
    const checks = new AppStoreHostChecksService(
      installations as never,
      events as never,
      { hosts: { exec, getTarget: async () => 'target' } } as never,
    );

    return { exec, installations, events, checks };
  };
  const target = 'target' as never;

  it('needs Docker Compose', async () => {
    await expect(setup({ code: 0 }).checks.requireCompose(target)).resolves.toBeUndefined();
    await expect(setup({ code: 1 }).checks.requireCompose(target)).rejects.toThrow('Docker Compose is not available');
  });

  it('asks nothing for an application that publishes nothing', async () => {
    const { checks, exec } = setup();
    const log: string[] = [];

    await checks.checkHost(target, installation({ ports: { db: { mode: 'private' } } }), log);

    expect(exec).not.toHaveBeenCalled();
    expect(log).toEqual(['Host checks passed']);
  });

  it('needs the addresses and the networks on the server', async () => {
    const ports = { api: { mode: 'address', hostPort: null, address: '203.0.113.5', protocol: 'tcp' } };

    await expect(
      setup({}, {}, { stdout: '203.0.113.9\n' }).checks.checkHost(target, installation({ ports }), []),
    ).rejects.toThrow('The server has no address 203.0.113.5');
    await expect(
      setup({ code: 1, stdout: 'shared\n' }).checks.checkHost(target, installation({ networks: ['shared'] }), []),
    ).rejects.toThrow('Docker networks not found on the server: shared');
  });

  it('looks only at applications that are not being changed', async () => {
    const { checks, exec } = setup();

    await checks.refreshStatus(installation({}, { status: 'updating' }));
    expect(exec).not.toHaveBeenCalled();
  });

  it('tells once that an application stopped', async () => {
    const { checks, events, installations } = setup({}, {});

    await checks.refreshStatus(installation({}));
    await checks.refreshStatus(installation({}, { status: 'stopped' }));

    expect(installations.updateStatus.mock.calls[0]).toEqual([
      'app',
      expect.objectContaining({ status: 'stopped', statusMessage: '0 of 0 containers are running' }),
    ]);
    expect(events.installation).toHaveBeenCalledTimes(1);
  });
});
