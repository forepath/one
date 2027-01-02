import { INTERCONNECT_PSK_DIR } from '../../constants/host/interconnect-host.constants';
import { createReconcileWorld, LINK_ID, type ReconcileWorld } from '../../testing/interconnect-reconcile.testing';
import { link, ITEM_ID } from '../../testing/interconnect-rows.testing';

describe('InterconnectSecretDeliveryService', () => {
  let world: ReconcileWorld;

  beforeEach(async () => {
    world = await createReconcileWorld();
  });

  it('relays a new pre-shared key to both ends without persisting it, as a sensitive change', async () => {
    const { members, links, changes, summaries, nm, secrets, services } = world;
    const pskLink = link(LINK_ID, 'm1', 'm2', { pskEnabled: true, pskGeneration: 1 });

    links.listByNetworkIds.mockResolvedValue([pskLink]);
    links.listByMemberIds.mockResolvedValue([pskLink]);

    expect(await services.reconciler.reconcileItem(ITEM_ID)).toBe('applied');

    const [, , plan] = nm.applyOwnedChange.mock.calls[0];
    const pskFile = plan.files.find(
      (file: { path: string }) => file.path === `${INTERCONNECT_PSK_DIR}/dic-0a1b2c3d.key`,
    );

    expect(plan.sensitive).toBe(true);
    expect(pskFile?.content).toMatch(/^[A-Za-z0-9+/]{43}=\n$/);
    expect(links.markPskApplied).toHaveBeenCalledWith(LINK_ID, 'a', 1);

    const key = pskFile.content.trim();

    // The same key waits for the other end (process memory only) and is never written to a repository.
    expect(secrets.psk(LINK_ID, 1, false)).toBe(key);

    for (const repo of [links, members, changes, summaries]) {
      for (const mock of Object.values(repo)) {
        expect(JSON.stringify(mock.mock.calls)).not.toContain(key);
      }
    }

    expect(JSON.stringify(nm.applyOwnedChange.mock.calls[0][2].details)).not.toContain(key);
  });

  it('starts a new key generation when the key is gone but the other end has it already', async () => {
    const { links, secrets, services } = world;
    const pskLink = link(LINK_ID, 'm1', 'm2', { pskEnabled: true, pskGeneration: 2, pskAppliedB: 2 });

    links.listByNetworkIds.mockResolvedValue([pskLink]);
    links.listByMemberIds.mockResolvedValue([pskLink]);
    links.bumpPskGeneration.mockResolvedValue(3);

    await services.reconciler.reconcileItem(ITEM_ID);

    expect(links.bumpPskGeneration).toHaveBeenCalledWith(LINK_ID);
    expect(links.markPskApplied).toHaveBeenCalledWith(LINK_ID, 'a', 3);
    expect(secrets.psk(LINK_ID, 3, false)).not.toBeNull();
  });
});
