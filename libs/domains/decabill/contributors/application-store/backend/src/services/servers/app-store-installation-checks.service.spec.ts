import { SwarmChangeConflict } from '../../utils/swarms/swarm-change-conflict.utils';

import { AppStoreInstallationChecksService } from './app-store-installation-checks.service';

describe('AppStoreInstallationChecksService', () => {
  const setup = (installation: object | null = { id: 'app', status: 'running' }, open: object | null = null) => {
    const leases = { releaseLeases: jest.fn(async () => []) };
    const changes = { saveOnServer: jest.fn(async (row: object) => row) };
    const checks = new AppStoreInstallationChecksService(
      { findByItemAndId: async () => installation } as never,
      { findOpenByInstallation: async () => open } as never,
      leases as never,
      changes as never,
    );

    return { leases, changes, checks };
  };
  const template = (more: object = {}, manifest: object = {}) =>
    ({
      version: '1.0.0',
      installable: true,
      lint: null,
      manifest: { targets: ['server'], ...manifest },
      ...more,
    }) as never;
  const service = { item: { configSnapshot: { osImage: 'debian-12' } } } as never;

  it('allows one change at a time', async () => {
    await expect(setup().checks.requireIdle('item', 'app')).resolves.toMatchObject({ id: 'app' });
    await expect(setup(null).checks.requireIdle('item', 'app')).rejects.toThrow('Installation not found');
    await expect(setup(undefined, {}).checks.requireIdle('item', 'app')).rejects.toThrow('in progress');
  });

  it('repeats a failed installation only when that is asked for', async () => {
    const { checks } = setup({ id: 'app', status: 'failed', lastDeployedAt: null });

    await expect(checks.requireIdle('item', 'app')).rejects.toThrow('retry or remove it');
    await expect(checks.requireIdle('item', 'app', { allowFailed: true })).resolves.toMatchObject({ id: 'app' });
  });

  it('accepts templates that fit the server', () => {
    const { checks } = setup();

    expect(() => checks.assertInstallable(template(), 'app', service)).not.toThrow();
    expect(() => checks.assertInstallable(template({ installable: false }), 'app', service)).toThrow('policy check');
    expect(() => checks.assertInstallable(template(), 'ingress', service)).toThrow('by the store itself');
    expect(() => checks.assertInstallable(template({}, { targets: ['swarm'] }), 'app', service)).toThrow(
      'only runs in a swarm',
    );
    expect(() => checks.assertInstallable(template({}, { compatibleOsImages: ['ubuntu-*'] }), 'app', service)).toThrow(
      'operating system (debian-12)',
    );
  });

  it('gives random addresses back when the row cannot be saved', async () => {
    const { changes, checks, leases } = setup();

    await expect(checks.saved('item', 'app', [], { name: 'one' })).resolves.toEqual({
      name: 'one',
      subscriptionItemId: 'item',
    });
    expect(leases.releaseLeases).not.toHaveBeenCalled();

    changes.saveOnServer.mockRejectedValueOnce(new SwarmChangeConflict('hostname_taken', 'a.de'));
    await expect(checks.saved('item', 'app', ['b.de'], {})).rejects.toThrow('a.de is already used on this server');
    expect(leases.releaseLeases).toHaveBeenCalledWith('item', 'app', ['b.de']);

    changes.saveOnServer.mockRejectedValueOnce(new SwarmChangeConflict('name_taken'));
    await expect(checks.saved('item', 'app', [], {})).rejects.toThrow('already installed on this service');
    changes.saveOnServer.mockRejectedValueOnce(new Error('down'));
    await expect(checks.saved('item', 'app', [], {})).rejects.toThrow('down');
  });
});
