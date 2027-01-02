import { createBackupWorker, ITEM, RUN, status } from '../../testing/backup-worker.testing';

describe('BackupHostTasksService', () => {
  const item = { id: ITEM } as never;

  it('installs missing tools first and says why a task did not start', async () => {
    const { hostTasks, host, setup } = createBackupWorker({ stdout: `DECABILL_RUN_STARTED ${RUN}` });

    setup.probe.mockResolvedValue('unknown');
    await expect(hostTasks.start(item, RUN, 'true', 'A=1\n')).resolves.toBeNull();
    expect(setup.install).toHaveBeenCalledTimes(1);
    expect(host.run).toHaveBeenCalledWith(item, expect.any(String), expect.objectContaining({ input: 'A=1\n' }));

    setup.install.mockResolvedValue(false);
    await expect(hostTasks.start(item, RUN, 'true', '')).resolves.toBe('tools_missing');
    host.canReach.mockResolvedValue(false);
    await expect(hostTasks.start(item, RUN, 'true', '')).resolves.toBe('server_unreachable');
  });

  it('tells a refused start from a server that does not answer', async () => {
    const { hostTasks, host } = createBackupWorker();

    await expect(hostTasks.start(item, RUN, 'true', '')).resolves.toBe('backup_failed');
    host.run.mockRejectedValue(new Error('no route'));
    await expect(hostTasks.start(item, RUN, 'true', '')).resolves.toBe('server_unreachable');
  });

  it('reads the state, or nothing while the server does not answer', async () => {
    const { hostTasks, host } = createBackupWorker({ stdout: status('exited', 0) });

    await expect(hostTasks.readResult(item, RUN)).resolves.toMatchObject({ state: 'exited', exitCode: 0 });
    host.run.mockRejectedValue(new Error('no route'));
    await expect(hostTasks.readResult(item, RUN)).resolves.toBeNull();
  });

  it('never fails when it stops or cleans up', async () => {
    const { hostTasks, host, access } = createBackupWorker();

    host.run.mockRejectedValue(new Error('no route'));
    await expect(hostTasks.stop('sub', ITEM, RUN)).resolves.toBeUndefined();
    await expect(hostTasks.recover(item, RUN)).resolves.toBeUndefined();
    expect(host.run).toHaveBeenCalledTimes(2);

    access.find.mockResolvedValue(null);
    await hostTasks.stop('sub', ITEM, RUN);
    expect(host.run).toHaveBeenCalledTimes(2);
  });
});
