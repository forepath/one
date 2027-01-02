import { NOW, ITEM, RUN, b64, status, createBackupWorker } from '../../testing/backup-worker.testing';

describe('BackupRestoreFollowerService', () => {
  it.each([
    [{ status: 'succeeded' }, 'queued'],
    [{ status: 'failed', error: 'nothing_to_back_up' }, 'queued'],
    [{ status: 'failed', error: 'target_unreachable' }, 'failed'],
    [{ status: 'canceled' }, 'failed'],
  ])('after the safety backup %j the restore is %s', async (safety, expected) => {
    const { restoreFollower, runs, restores } = createBackupWorker();

    restores.listOpen.mockResolvedValue([{ id: 'x', status: 'waiting', safetyRunId: 's' }]);
    runs.findById.mockResolvedValue(safety);
    await restoreFollower.followAll(NOW);

    expect(restores.transition).toHaveBeenCalledWith('x', 'waiting', expect.objectContaining({ status: expected }));
  });

  it('waits for the restart of a restored server and takes its final result', async () => {
    const { restoreFollower, restores, host, events } = createBackupWorker();
    const restore = {
      id: RUN,
      status: 'running',
      subscriptionId: 'sub',
      subscriptionItemId: ITEM,
      startedAt: NOW,
      queuedAt: NOW,
    };

    restores.listOpen.mockResolvedValue([restore]);
    host.run.mockResolvedValue({ code: 0, stdout: status('exited', 0, ['@restart']), stderr: '' });
    await restoreFollower.followAll(NOW);
    expect(restores.transition).toHaveBeenCalledWith(RUN, 'running', expect.objectContaining({ status: 'finishing' }));
    expect(events.restoreFinished).not.toHaveBeenCalled();

    restore.status = 'finishing';
    host.run.mockResolvedValue({ code: 0, stdout: `${status('exited', 0)}\n@@finished 0`, stderr: '' });
    await restoreFollower.followAll(NOW);
    expect(events.restoreFinished).toHaveBeenCalledTimes(1);
  });

  it('names what stays stopped after a restore that was cut off', async () => {
    const { restoreFollower, restores, host } = createBackupWorker();
    const open = { id: RUN, status: 'running', subscriptionItemId: ITEM, startedAt: NOW, queuedAt: NOW };

    restores.listOpen.mockResolvedValue([open]);
    host.run.mockResolvedValue({
      code: 0,
      stdout: status('lost', '-', [`@left ${b64('project_stopped:shop')}`]),
      stderr: '',
    });
    await restoreFollower.followAll(NOW);
    expect(restores.transition).toHaveBeenCalledWith(
      RUN,
      'running',
      expect.objectContaining({ status: 'failed', error: 'interrupted', warnings: ['project_stopped:shop'] }),
    );
  });
});
