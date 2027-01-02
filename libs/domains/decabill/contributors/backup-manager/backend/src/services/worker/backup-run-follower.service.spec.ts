import { NOW, RUN, createBackupWorker } from '../../testing/backup-worker.testing';

describe('BackupRunFollowerService', () => {
  it('keeps following while the server cannot be reached, and stops after the limit', async () => {
    const { runFollower, host, runs } = createBackupWorker();

    host.run.mockRejectedValue(new Error('no route'));
    await runFollower.followAll(new Date(NOW.getTime() + 3_600_000));
    expect(runs.transition).not.toHaveBeenCalled();

    await runFollower.followAll(new Date(NOW.getTime() + 25 * 3_600_000));
    expect(runs.transition).toHaveBeenCalledWith(RUN, 'running', expect.objectContaining({ error: 'timeout' }));
  });
});
