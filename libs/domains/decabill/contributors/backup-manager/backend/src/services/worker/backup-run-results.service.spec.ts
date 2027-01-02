import { NOW, RUN, b64, status, FILES_LINE, createBackupWorker } from '../../testing/backup-worker.testing';

describe('BackupRunResultsService', () => {
  it('finishes a backup: sizes, first use of the set, retention', async () => {
    const { runFollower, runs, sets, targets, events } = createBackupWorker({
      stdout: status('exited', 0, ['@initialized', FILES_LINE]),
    });
    const old = Array.from({ length: 60 }, (_, index) => ({
      id: `r${index}`,
      finishedAt: new Date(NOW.getTime() - index * 86_400_000),
    }));

    runs.listUsableBySets.mockResolvedValue(old);
    await runFollower.followAll(NOW);

    expect(runs.transition).toHaveBeenCalledWith(
      RUN,
      'running',
      expect.objectContaining({ status: 'succeeded', bytesTotal: '10', bytesAdded: '4' }),
    );
    expect(sets.update).toHaveBeenCalledWith('set', { initialized: true });
    expect(targets.update).toHaveBeenCalledWith('target', expect.objectContaining({ status: 'verified' }));
    expect(runs.markDeleting.mock.calls[0][0].length).toBeGreaterThan(0);
    expect(runs.markDeleting.mock.calls[0][0]).not.toContain('r0');
    expect(events.runFinished).toHaveBeenCalledTimes(1);
  });

  it('pins the host key only for the server that the run used', async () => {
    const key = `ssh-ed25519 ${'A'.repeat(68)}`;
    const keys = (...fields: string[]) => `@hostkeys ${[key, ...fields].map(b64).join(' ')}`;
    const named = createBackupWorker({ stdout: status('exited', 0, [keys('old.example.org', '2222'), FILES_LINE]) });

    await named.runFollower.followAll(NOW);
    expect(named.targets.pinHostKeys).toHaveBeenCalledWith('target', { host: 'old.example.org', port: 2222 }, [key]);
    expect(named.targets.update).not.toHaveBeenCalledWith(
      'target',
      expect.objectContaining({ config: expect.anything() }),
    );

    // A run started before the update does not name its server.
    const unnamed = createBackupWorker({ stdout: status('exited', 0, [keys(), FILES_LINE]) });

    await unnamed.runFollower.followAll(NOW);
    expect(unnamed.targets.pinHostKeys).not.toHaveBeenCalled();
  });

  it('reports a finished backup once when another process was faster', async () => {
    const { runFollower, runs, events } = createBackupWorker({ stdout: status('exited', 0, [FILES_LINE]) });

    runs.transition.mockResolvedValue(false);
    await runFollower.followAll(NOW);

    expect(events.runFinished).not.toHaveBeenCalled();
    expect(runs.markDeleting).not.toHaveBeenCalled();
  });

  it('never counts a run without a snapshot as a backup', async () => {
    const { runFollower, runs } = createBackupWorker({ stdout: status('exited', 0) });

    await runFollower.followAll(NOW);

    expect(runs.transition).toHaveBeenCalledWith(RUN, 'running', expect.objectContaining({ status: 'failed' }));
  });

  it('starts a new set after a missing or unreadable one', async () => {
    const { runFollower, sets, runs } = createBackupWorker({ stdout: status('exited', 27) });

    await runFollower.followAll(NOW);

    expect(sets.update).toHaveBeenCalledWith('set', { retired: true });
    expect(runs.transition).toHaveBeenCalledWith(RUN, 'running', expect.objectContaining({ error: 'set_missing' }));
  });
});
