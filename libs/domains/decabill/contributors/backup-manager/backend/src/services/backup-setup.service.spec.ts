import { BACKUP_READY_MARKER } from '../constants/backup-host.constants';

import { BackupSetupService } from './backup-setup.service';

describe('BackupSetupService', () => {
  const item = { id: 'item-1' } as never;

  function build(result: object = { code: 0, stdout: BACKUP_READY_MARKER }) {
    const host = { run: jest.fn(async () => result) };

    return { host, setup: new BackupSetupService(host as never) };
  }

  it('installs once per server at a time', async () => {
    const { host, setup } = build();
    const first = setup.install(item);

    expect(setup.install(item)).toBe(first);
    expect(setup.status('item-1')).toBe('installing');
    await expect(first).resolves.toBe(true);
    expect(setup.status('item-1')).toBe('ready');
    expect(host.run).toHaveBeenCalledTimes(1);
  });

  it('remembers a failed setup', async () => {
    const { host, setup } = build({ code: 1, stdout: '' });

    await expect(setup.install(item)).resolves.toBe(false);
    expect(setup.status('item-1')).toBe('failed');

    host.run.mockRejectedValue(new Error('no route'));
    await expect(setup.install(item)).resolves.toBe(false);
  });

  it('asks the server when it does not know', async () => {
    const { host, setup } = build();

    await expect(setup.probe(item)).resolves.toBe('ready');
    await expect(setup.probe(item)).resolves.toBe('ready');
    expect(host.run).toHaveBeenCalledTimes(1);

    await setup.uninstall(item);
    expect(setup.status('item-1')).toBe('unknown');

    host.run.mockRejectedValue(new Error('no route'));
    await expect(setup.probe(item)).resolves.toBe('unknown');
  });
});
