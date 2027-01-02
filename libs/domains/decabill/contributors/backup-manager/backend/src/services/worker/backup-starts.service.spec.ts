import { gunzipSync } from 'node:zlib';

import { contents, ITEM, RUN, createBackupWorker } from '../../testing/backup-worker.testing';

describe('BackupStartsService', () => {
  it('starts one task per server and passes credentials over stdin only', async () => {
    const { starts, runs, run, host, sets } = createBackupWorker();

    run['status'] = 'queued';
    run['setId'] = null;
    runs.listByStatus.mockImplementation(async (wanted: string) => (wanted === 'queued' ? [run, { ...run }] : []));
    host.run.mockResolvedValue({ code: 0, stdout: `DECABILL_RUN_STARTED ${RUN}`, stderr: '' });
    await starts.startQueued();

    expect(host.run).toHaveBeenCalledTimes(1);

    const [, script, options] = host.run.mock.calls[0];

    expect(script).not.toContain('secret-login');
    expect(script).not.toContain('set-password');
    expect(options?.input).toBeTruthy();
    // The password of the service's earlier set is used again: one recovery kit opens all.
    expect(sets.create).toHaveBeenCalledWith(expect.objectContaining({ password: 'set-password', retired: false }));

    sets.isItemBusy.mockResolvedValue(true);
    await starts.startQueued();
    expect(host.run).toHaveBeenCalledTimes(1);
  });

  it('never restores to a server of another customer', async () => {
    const { starts, restores, host } = createBackupWorker({ context: { ownerUserId: 'other' } });

    restores.listOpen.mockResolvedValue([
      { id: RUN, status: 'queued', userId: 'user', runId: RUN, subscriptionId: 'sub', subscriptionItemId: ITEM },
    ]);
    await starts.startQueued();

    expect(host.run).not.toHaveBeenCalled();
    expect(restores.transition).toHaveBeenLastCalledWith(RUN, 'running', expect.objectContaining({ status: 'failed' }));
  });

  it('backs up applications as their Compose projects', async () => {
    const { starts, runs, run, host, applications } = createBackupWorker();
    const scripts = async (): Promise<string> => {
      host.run.mockClear();
      await starts.startQueued();

      const packed = /printf '%s' '([A-Za-z0-9+/=]+)'/.exec(host.run.mock.calls[0][1])?.[1] ?? '';
      const inner = /[A-Za-z0-9+/=]{200,}/.exec(Buffer.from(packed, 'base64').toString('utf-8'))?.[0] ?? '';

      return gunzipSync(Buffer.from(inner, 'base64')).toString('utf-8');
    };

    Object.assign(run, { status: 'queued', contents: { ...contents, entireServer: false, applications: ['app-1'] } });
    runs.listByStatus.mockImplementation(async (wanted: string) => (wanted === 'queued' ? [run] : []));
    host.run.mockResolvedValue({ code: 0, stdout: `DECABILL_RUN_STARTED ${RUN}`, stderr: '' });
    applications.findApplications.mockResolvedValue([
      { installationId: 'app-1', name: 'Wiki', project: 'decabill-wiki' },
      { installationId: 'app-2', name: 'Shop', project: 'decabill-shop' },
    ]);

    expect(await scripts()).toContain('decabill-wiki');
    expect(await scripts()).not.toContain('decabill-shop');

    // Without an add-on that installs applications.
    applications.findApplications.mockResolvedValue(null);
    expect(await scripts()).not.toContain('decabill-wiki');
  });
});
