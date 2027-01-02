import { BACKUP_USABLE_STATUSES } from '../../constants/backup-model.constants';
import { NOW, RUN, SNAPSHOT, createBackupWorker } from '../../testing/backup-worker.testing';

describe('BackupRemovalService', () => {
  it('purges a set only when none of its backups stay, and never while a restore reads it', async () => {
    const { removal, sets, runs, host, set, restores } = createBackupWorker();
    const candidate = { ...set, initialized: true, retired: true };
    const deleting = [{ id: 'r1', snapshots: [{ id: SNAPSHOT, kind: 'files' }] }];

    sets.listCleanupCandidates.mockResolvedValue([candidate]);
    runs.listDeletingBySet.mockResolvedValue(deleting);
    runs.listUsableBySets.mockResolvedValue([{ id: 'r2', status: BACKUP_USABLE_STATUSES[0] }]);
    host.run.mockResolvedValue({ code: 0, stdout: 'DECABILL_RUN_STARTED', stderr: '' });
    await removal.removeExpired(NOW);
    expect(sets.claimCleanup).toHaveBeenCalledTimes(1);
    expect(sets.delete).not.toHaveBeenCalled();

    restores.listOpen.mockResolvedValue([{ status: 'running', runId: RUN }]);
    await removal.removeExpired(NOW);
    expect(sets.claimCleanup).toHaveBeenCalledTimes(1);
  });
});
