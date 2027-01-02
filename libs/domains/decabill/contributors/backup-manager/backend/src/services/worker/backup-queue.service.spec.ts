import { NOW, ITEM, RUN, createBackupWorker } from '../../testing/backup-worker.testing';

describe('BackupQueueService', () => {
  it('takes the longest pause of a plan over into its backups', async () => {
    const { queue, runs, plan } = createBackupWorker();

    await queue.addDue(NOW);
    Object.assign(plan, { pauseContainers: true, maxPauseSeconds: 90 });
    await queue.addDue(NOW);

    expect(runs.create).toHaveBeenNthCalledWith(1, expect.objectContaining({ pauseSeconds: null }));
    expect(runs.create).toHaveBeenNthCalledWith(2, expect.objectContaining({ pauseSeconds: 90 }));
  });

  it('queues a due plan once and moves its next start on', async () => {
    const { queue, runs, plans } = createBackupWorker();

    await queue.addDue(NOW);

    expect(plans.advance).toHaveBeenCalledWith(expect.anything(), new Date('2026-12-29T02:00:00Z'));
    expect(runs.create).toHaveBeenCalledWith(expect.objectContaining({ trigger: 'schedule', status: 'queued' }));

    plans.advance.mockResolvedValue(false);
    await queue.addDue(NOW);
    expect(runs.create).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['no target', { target: null }],
    ['a target of another customer', { target: { userId: 'other' } }],
    ['a suspended service', { context: { item: { id: ITEM, suspendedAt: NOW } } }],
    ['no service', { context: null }],
  ])('only waits with %s', async (_name, options) => {
    const { queue, runs, plans } = createBackupWorker(options);

    await queue.addDue(NOW);

    expect(plans.advance).toHaveBeenCalled();
    expect(runs.create).not.toHaveBeenCalled();
  });

  it.each([
    ['queued', 0],
    ['running', 1],
  ])('takes back a %s backup', async (state, stops) => {
    const { queue, runs, run, host } = createBackupWorker();

    (runs.transition as jest.Mock).mockImplementation(async (_id: string, from: string) => from === state);

    await expect(queue.cancelRun(run as never)).resolves.toBe(true);
    expect(host.run).toHaveBeenCalledTimes(stops);

    runs.transition.mockResolvedValue(false);
    await expect(queue.cancelRun(run as never)).resolves.toBe(false);
  });

  it('takes back a restore before it started, with its safety backup', async () => {
    const { queue, runs, restores } = createBackupWorker();

    await expect(queue.cancelRestore({ id: 'x', safetyRunId: RUN } as never)).resolves.toBe(true);
    expect(runs.transition).toHaveBeenCalledWith(RUN, 'queued', expect.objectContaining({ status: 'canceled' }));

    restores.transition.mockResolvedValue(false);
    await expect(queue.cancelRestore({ id: 'x', safetyRunId: RUN } as never)).resolves.toBe(false);
  });
});
