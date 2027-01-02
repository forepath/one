import {
  candidate,
  copyOf,
  currentLabels,
  dateOf,
  highest,
  mayStart,
  mayStay,
  reachable,
  restoreOf,
} from './volume-copies.utils';
import { volumeNodeLabel } from './volume-names.utils';

const node = { itemId: 'a', dockerNodeId: 'n1' } as never;
const row = (overrides: object = {}) =>
  ({
    id: 'v1',
    itemId: 'a',
    perServer: false,
    kind: 'volume',
    placedAt: new Date(),
    decision: null,
    ...overrides,
  }) as never;
const view = (overrides: object = {}) =>
  ({
    rows: [row()],
    copies: [{ volumeId: 'v1', itemId: 'a', state: 'ready', count: 4 }],
    status: new Map([['a', new Map([['v1', { state: 'ready', held: false }]])]]),
    ...overrides,
  }) as never;

describe('volume-copies.utils', () => {
  it('reads the volumes that are pinned to each server', () => {
    const observation = {
      nodes: [{ dockerNodeId: 'n1', facts: { labels: { [volumeNodeLabel('v1')]: '1', disk: 'ssd' } } }],
    };

    expect(currentLabels({ observation, nodes: [node, { itemId: 'b', dockerNodeId: null }] } as never)).toEqual(
      new Map([
        ['a', new Set(['v1'])],
        ['b', new Set()],
      ]),
    );
  });

  it('takes the highest counter of a volume, of one server when every server has its own data', () => {
    const copies = [
      { volumeId: 'v1', itemId: 'a', count: 4 },
      { volumeId: 'v1', itemId: 'b', count: 7 },
      { volumeId: 'v2', itemId: 'a', count: 9 },
    ];

    expect(highest({ copies } as never, row(), 'a')).toBe(7);
    expect(highest({ copies } as never, row({ perServer: true }), 'a')).toBe(4);
    expect(highest({ copies: [] } as never, row())).toBe(0);
    expect(copyOf({ copies } as never, { id: 'v1' }, 'b')).toBe(copies[1]);
  });

  it('notes a restore once, from the note or from the counter', () => {
    const seen = { count: 4, restored: { at: 100, backupAt: 50 } } as never;

    expect(restoreOf({ restoredAt: null } as never, seen)).toEqual({
      restoredAt: new Date(100_000),
      backupAt: new Date(50_000),
    });
    expect(restoreOf({ restoredAt: new Date(100_000) } as never, seen)).toEqual({});
    expect(restoreOf({ seenAt: new Date(50_000), count: 4 } as never, { count: 100 } as never)).toEqual({
      restoredAt: new Date(100_000),
      backupAt: null,
    });
    // Only started once more.
    expect(restoreOf({ seenAt: new Date(50_000), count: 4 } as never, { count: 5 } as never)).toEqual({});
  });

  it('keeps a label while nothing speaks against it', () => {
    expect(mayStay(view(), node, 'v1')).toBe(true);
    expect(mayStay(view({ status: new Map() }), node, 'v1')).toBe(true);
    expect(mayStay(view({ rows: [row({ decision: { action: 'move' } })] }), node, 'v1')).toBe(false);
    expect(mayStay(view({ rows: [row({ itemId: 'b' })] }), node, 'v1')).toBe(false);
    expect(mayStay(view({ status: new Map([['a', new Map([['v1', { state: 'name_taken' }]])]]) }), node, 'v1')).toBe(
      false,
    );
    expect(mayStay(view(), node, 'v2')).toBe(false);
  });

  it('starts a service only with data that was seen and is not locked', () => {
    expect(mayStart(view(), node, row())).toBe(true);
    expect(mayStart(view({ status: new Map() }), node, row())).toBe(false);
    expect(mayStart(view({ status: new Map() }), node, row({ kind: 'plugin' }))).toBe(true);
    expect(mayStart(view(), node, row({ placedAt: null }))).toBe(false);
    expect(
      mayStart(view({ status: new Map([['a', new Map([['v1', { state: 'ready', held: true }]])]]) }), node, row()),
    ).toBe(false);
  });

  it('only uses servers that answered in this pass', () => {
    const server = { name: 'A' };

    expect(reachable({ servers: new Map([['a', server]]) } as never, view(), 'a')).toBe(server);
    expect(reachable({ servers: new Map([['a', server]]) } as never, view({ status: new Map() }), 'a')).toBeNull();
  });

  it('describes found data and reads dates', () => {
    expect(candidate(node, { name: 'A' } as never, { source: 'docker:data', bytes: 5 })).toEqual({
      itemId: 'a',
      serverName: 'A',
      source: 'docker:data',
      bytes: 5,
    });
    expect([dateOf(null), dateOf('1970-01-01T00:00:00.000Z')]).toEqual([null, new Date(0)]);
  });
});
