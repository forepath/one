import { canContinue, keptVolumes, mayHaveData } from './kept-volumes.utils';

const row = (overrides: object = {}) =>
  ({
    stackName: 'shop',
    key: 'data',
    kind: 'volume',
    fromImage: false,
    perServer: false,
    placedAt: new Date(),
    decision: null,
    users: [],
    state: 'ready',
    reason: null,
    candidates: [],
    ...overrides,
  }) as never;

describe('kept-volumes.utils', () => {
  it('only calls a volume empty that never had a folder and for which nothing was found', () => {
    const fresh = { placedAt: null, state: 'planned' };

    expect(mayHaveData(row(fresh))).toBe(false);
    expect(mayHaveData(row({ ...fresh, candidates: [{ source: 'volume:v2' }] }))).toBe(false);

    for (const more of [
      { placedAt: new Date() },
      { decision: { action: 'take_over' } },
      { decision: { action: 'start_empty' }, kind: 'bind' },
      { candidates: [{ source: 'docker:data' }] },
      { state: 'question', reason: 'server_unchecked' },
      { reason: 'searching' },
    ]) {
      expect(mayHaveData(row({ ...fresh, ...more }))).toBe(true);
    }
  });

  it('goes on only with data of the same kind that nobody else uses', () => {
    const wanted = { kind: 'volume', perServer: false } as never;

    expect(canContinue(row(), 'shop', wanted)).toBe(true);
    expect(canContinue(row({ users: [{ stack: 'shop' }] }), 'shop', wanted)).toBe(true);
    expect(canContinue(row({ users: [{ stack: 'other' }] }), 'shop', wanted)).toBe(false);
    expect(canContinue(row({ decision: { action: 'move' } }), 'shop', wanted)).toBe(false);
    expect(canContinue(row({ perServer: true }), 'shop', wanted)).toBe(false);
  });

  it('finds data that may have a new name', () => {
    const wanted = { stackName: 'web', key: 'db:/data', fromImage: true };
    const samePath = row({ key: 'old:/data', fromImage: true });
    const sameKey = row({ key: 'db:/data' });
    const sameStack = row({ stackName: 'web' });
    const unrelated = row({ key: 'x' });
    const ofOthers = row({ users: [{ stack: 'other' }], key: 'db:/data' });
    const rows = [samePath, sameKey, sameStack, unrelated, ofOthers];

    expect(keptVolumes(rows, new Set(), 'web', wanted)).toEqual([samePath, sameKey, sameStack]);
    expect(keptVolumes(rows, new Set([sameKey]), 'web', wanted)).toEqual([samePath, sameStack]);
  });
});
