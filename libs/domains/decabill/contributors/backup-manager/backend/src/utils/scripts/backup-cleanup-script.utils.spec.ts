import { RUN, SNAP } from '../../testing/backup-script-inputs.testing';

import { buildBackupCleanupScript } from './backup-cleanup-script.utils';

describe('buildBackupCleanupScript', () => {
  it('forgets only the named backups and keeps the folder of the set', () => {
    const script = buildBackupCleanupScript({ runId: RUN, snapshotIds: [SNAP], purgeLocation: null });

    expect(script).toContain(SNAP);
    expect(script).not.toContain('purge ');
  });

  it('removes the folder of a set without backups', () => {
    expect(buildBackupCleanupScript({ runId: RUN, snapshotIds: [], purgeLocation: 'T:x/y' })).toContain(`'T:x/y'`);
  });
});
