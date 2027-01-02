import { createBackupWorker } from '../../testing/backup-worker.testing';

describe('BackupRestoreResultsService', () => {
  const restore = () => ({ id: 'x', status: 'running' }) as never;
  const result = (extra: object = {}) => ({ finishedCode: null, warnings: [], log: 'log', ...extra }) as never;

  it.each([
    [{}, 'succeeded', null],
    [{ warnings: ['import_failed:db'] }, 'warning', null],
    [{ finishedCode: 3 }, 'failed', 'restore_failed'],
  ])('stores the result %j as %s and reports it', async (extra, status, error) => {
    const { restoreResults, restores, events } = createBackupWorker();

    await restoreResults.finish(restore(), result(extra));

    expect(restores.transition).toHaveBeenCalledWith('x', 'running', expect.objectContaining({ status, error }));
    expect(events.restoreFinished).toHaveBeenCalledWith(expect.objectContaining({ id: 'x', status }));
  });

  it('reports nothing when another process was faster', async () => {
    const { restoreResults, restores, events } = createBackupWorker();

    restores.transition.mockResolvedValue(false);
    await restoreResults.finish(restore(), result());
    await restoreResults.fail(restore(), 'timeout');

    expect(events.restoreFinished).not.toHaveBeenCalled();
  });
});
