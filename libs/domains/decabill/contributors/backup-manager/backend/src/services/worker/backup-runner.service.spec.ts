import { createBackupWorker, NOW } from '../../testing/backup-worker.testing';

describe('BackupRunnerService', () => {
  it('does everything that is due, in this order, also when a step fails', async () => {
    const { runner, queue, runFollower, restoreFollower, starts, removal, overdue } = createBackupWorker();
    const order: string[] = [];
    const note = (name: string) => async (): Promise<void> => {
      order.push(name);

      if (name === 'follow') throw new Error('no route');
    };

    jest.spyOn(queue, 'addDue').mockImplementation(note('queue'));
    jest.spyOn(runFollower, 'followAll').mockImplementation(note('follow'));
    jest.spyOn(restoreFollower, 'followAll').mockImplementation(note('restores'));
    jest.spyOn(starts, 'startQueued').mockImplementation(note('start'));
    jest.spyOn(removal, 'removeExpired').mockImplementation(note('cleanup'));
    jest.spyOn(overdue, 'reportOverdue').mockImplementation(note('overdue'));
    jest.spyOn(removal, 'pruneHistory').mockImplementation(note('prune'));

    await runner.runOnce(NOW);

    expect(order).toEqual(['queue', 'follow', 'restores', 'start', 'cleanup', 'overdue', 'prune']);
  });

  it('starts queued work once while a start is still going on', async () => {
    const { runner, starts } = createBackupWorker();
    let finish = (): void => undefined;
    const start = jest.spyOn(starts, 'startQueued').mockReturnValue(new Promise((resolve) => (finish = resolve)));

    runner.startSoon();
    runner.startSoon();
    expect(start).toHaveBeenCalledTimes(1);

    finish();
    await new Promise((resolve) => setImmediate(resolve));
    runner.startSoon();
    expect(start).toHaveBeenCalledTimes(2);
  });
});
