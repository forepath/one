import { NetworkManagerApiService } from './network-manager-api.service';

describe('NetworkManagerApiService', () => {
  const setup = {
    getReadiness: jest.fn().mockResolvedValue('ready'),
    peekReadiness: jest.fn().mockResolvedValue('pending'),
    ensureTooling: jest.fn().mockResolvedValue({ started: true, installed: false }),
  };
  const ownedChanges = {
    applyOwnedChange: jest.fn().mockResolvedValue({ changeId: 'c1' }),
    deleteOwnedRows: jest.fn(),
    listOwnedRows: jest.fn().mockResolvedValue({ rules: [], entries: [] }),
    detectForModule: jest.fn().mockResolvedValue({ interfaces: [], primaryInterface: null }),
  };
  const api = new NetworkManagerApiService(setup as never, ownedChanges as never);
  const target = { subscriptionId: 'sub-1', itemId: 'item-1' };

  beforeEach(() => jest.clearAllMocks());

  it('answers about the tooling', async () => {
    expect(await api.getReadiness(target)).toBe('ready');
    expect(setup.getReadiness).toHaveBeenCalledWith('sub-1', 'item-1');
    expect(await api.peekReadiness(target)).toBe('pending');
    expect(await api.ensureTooling(target)).toEqual({ started: true, installed: false });
  });

  it('removes one reference with the rows it has', async () => {
    await api.removeOwned(target, 'interconnect', 'member-1', { kind: 'interconnect.leave' });

    expect(ownedChanges.applyOwnedChange).toHaveBeenCalledWith(
      'sub-1',
      'item-1',
      { module: 'interconnect', ref: 'member-1' },
      { kind: 'interconnect.leave', removeRuleRefs: ['member-1'], removeEntryRefs: ['member-1'] },
    );
  });

  it('removes everything of an add-on', async () => {
    await api.removeOwned(target, 'interconnect');

    expect(ownedChanges.applyOwnedChange).toHaveBeenCalledWith(
      'sub-1',
      'item-1',
      { module: 'interconnect', ref: 'all' },
      { kind: 'interconnect.remove' },
      true,
    );
  });

  it('passes the rest on', async () => {
    const plan = { kind: 'interconnect.join' };

    await api.applyOwnedChange(target, { module: 'interconnect', ref: 'm' }, plan);
    await api.deleteOwnedRows(target, 'interconnect');

    expect(ownedChanges.applyOwnedChange).toHaveBeenCalledWith(
      'sub-1',
      'item-1',
      { module: 'interconnect', ref: 'm' },
      plan,
    );
    expect(ownedChanges.deleteOwnedRows).toHaveBeenCalledWith('sub-1', 'item-1', 'interconnect');
    expect(await api.listOwned(target, 'interconnect')).toEqual({ rules: [], entries: [] });
    expect(await api.listBindableAddresses(target)).toEqual([]);
  });
});
