import { find, keptQuestion, uncheckedText } from './stack-preparation.utils';

const kept = {
  id: 'v1',
  stackName: 'shop',
  key: 'data',
  kind: 'volume',
  perServer: false,
  itemId: 'a',
  serverName: 'A',
  placedAt: new Date(),
  decision: null,
  candidates: [],
  users: [],
};
const wanted = { stackName: 'shop', key: 'pg', kind: 'volume', perServer: false, users: [{ stack: 'shop' }] } as never;
const pass = { manager: { node: { itemId: 'm' } }, servers: new Map() } as never;

describe('stack-preparation.utils', () => {
  it('names at most five servers', () => {
    const servers = Array.from({ length: 6 }, (_, index) => ({ serverName: `s${index}` }));

    expect(uncheckedText([])).toBe('');
    expect(uncheckedText(servers.slice(0, 2))).toBe(' (could not be searched: s0, s1)');
    expect(uncheckedText(servers)).toBe(' (could not be searched: s0, s1, s2, s3, s4, ...)');
  });

  it('finds a volume by stack and key', () => {
    const view = { rows: [kept] } as never;

    expect(find(view, { stackName: 'shop', key: 'data' })).toBe(kept);
    expect(find(view, { stackName: '', key: 'data' })).toBeUndefined();
  });

  it('asks about kept data before a new volume is created', () => {
    expect(keptQuestion(pass, { copies: [] } as never, wanted, [])).toEqual({});
    expect(keptQuestion(pass, { copies: [] } as never, wanted, [kept] as never)).toMatchObject({
      state: 'question',
      reason: 'kept_data',
      candidates: [{ itemId: 'a', serverName: 'A', source: 'volume:v1', name: 'shop / data' }],
    });
  });

  it('marks data the volume cannot go on with, and takes any server of a global service', () => {
    const copies = [
      { volumeId: 'v1', itemId: 'b', state: 'retired' },
      { volumeId: 'v1', itemId: 'c', state: 'ready' },
    ];

    expect(
      keptQuestion(pass, { copies } as never, wanted, [{ ...kept, itemId: null, perServer: true }] as never).candidates,
    ).toEqual([expect.objectContaining({ itemId: 'c', usable: false })]);
  });
});
