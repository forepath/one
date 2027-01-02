import { NOW, createBackupWorker } from '../../testing/backup-worker.testing';

describe('BackupOverdueService', () => {
  it('reports an overdue plan once', async () => {
    const { overdue, events, plan } = createBackupWorker();

    await overdue.reportOverdue(NOW);
    expect(events.reportOverdue).toHaveBeenCalledTimes(1);

    plan.overdueNotifiedAt = NOW as never;
    await overdue.reportOverdue(NOW);
    expect(events.reportOverdue).toHaveBeenCalledTimes(1);
  });
});
