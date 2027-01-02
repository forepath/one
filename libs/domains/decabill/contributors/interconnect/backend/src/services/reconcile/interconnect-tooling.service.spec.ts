import { createReconcileWorld } from '../../testing/interconnect-reconcile.testing';
import { item, ITEM_ID, KEY_B, SUB_ID, USER_ID } from '../../testing/interconnect-rows.testing';

describe('InterconnectToolingService', () => {
  it('installs in the background, stores the key and brings the server in line', async () => {
    const { members, summaries, host, local, services } = await createReconcileWorld();

    await expect(services.tooling.startToolingInstall(item() as never, [local], USER_ID)).resolves.toBe('joining');
    expect(members.transitionStatus).toHaveBeenCalledWith('m1', ['waiting', 'failed', 'unreachable'], 'joining', {
      error: null,
    });

    const [, kind, callbacks] = host['startTooling'].mock.calls[0];

    expect(kind).toBe('install');
    await callbacks.onDone({ publicKey: KEY_B, wireguardAvailable: true });

    expect(summaries.upsert).toHaveBeenCalledWith(
      ITEM_ID,
      SUB_ID,
      expect.objectContaining({ toolingInstalled: true, publicKey: KEY_B, appliedHash: null }),
    );
    expect(members.updateState).toHaveBeenCalledWith('m1', { publicKey: KEY_B });
    expect(services.queue.trigger).toHaveBeenCalledWith([ITEM_ID], 0);
  });

  it('says that the installation failed, and does not start it again on its own', async () => {
    const { members, summaries, host, events, local, services } = await createReconcileWorld();

    services.tooling.ensureTooling(item() as never, USER_ID);
    await host['startTooling'].mock.calls[0][2].onFailure(new Error('no network'));
    expect(summaries.upsert).toHaveBeenCalledWith(ITEM_ID, SUB_ID, {
      error: 'The Interconnect tooling could not be installed',
    });
    expect(events['memberFailed']).toHaveBeenCalled();

    host['toolingFailure'].mockReturnValue('no network');
    await expect(services.tooling.startToolingInstall(item() as never, [local], USER_ID)).resolves.toBe('failed');
    expect(members.transitionStatus).toHaveBeenLastCalledWith('m1', ['waiting', 'joining'], 'failed', {
      error: 'The Interconnect tooling could not be installed',
      syncStatus: 'failed',
    });
    expect(host['startTooling']).toHaveBeenCalledTimes(1);
  });
});
