import { UNCHECKED_SOURCE } from '../../constants/swarm-volume-reasons.constants';

import { toVolumeDto } from './volume-dtos.utils';

const row = (overrides: object = {}) =>
  ({
    id: 'v1',
    stackName: '',
    key: 'data',
    perServer: false,
    itemId: 'a',
    serverName: 'A',
    state: 'ready',
    reason: null,
    candidates: [],
    decision: null,
    placedAt: new Date(0),
    users: [{ stack: 'shop', service: 'db' }],
    ...overrides,
  }) as never;
const copies = [
  { volumeId: 'v1', itemId: 'a', state: 'missing', seenAt: new Date(0), restoredAt: null, backupAt: null },
  { volumeId: 'v2', itemId: 'a', state: 'missing' },
] as never;

describe('volume-dtos.utils', () => {
  it('shows a volume with its own copies and the last known name of a server', () => {
    expect(toVolumeDto(row(), copies, new Map(), [])).toMatchObject({
      stack: null,
      directory: '/var/lib/decabill/volumes/v1',
      services: ['shop_db'],
      question: null,
      placedAt: '1970-01-01T00:00:00.000Z',
      copies: [{ itemId: 'a', serverName: 'A', state: 'missing', seenAt: '1970-01-01T00:00:00.000Z' }],
    });
  });

  it('asks about the servers that are concerned', () => {
    expect(toVolumeDto(row({ state: 'missing' }), copies, new Map(), []).question).toMatchObject({
      state: 'missing',
      itemIds: ['a'],
    });

    const candidates = [
      { itemId: 'c', serverName: 'C', source: 'docker:data', bytes: 1 },
      { itemId: 'b', serverName: 'B', source: UNCHECKED_SOURCE, bytes: null },
    ];

    expect(toVolumeDto(row({ state: 'question', candidates }), copies, new Map(), []).question).toMatchObject({
      itemIds: ['c'],
      unchecked: ['b'],
    });
  });

  it('asks nothing after a decision or without a service that could start', () => {
    const question = (overrides: object) => toVolumeDto(row(overrides), copies, new Map(), []).question;

    expect(question({ state: 'missing', decision: { action: 'start_empty' } })).toBeNull();
    expect(question({ state: 'question', placedAt: null, users: [] })).toBeNull();
    expect(question({ state: 'failed' })).toBeNull();
  });
});
