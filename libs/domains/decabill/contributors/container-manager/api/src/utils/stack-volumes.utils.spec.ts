import type { SwarmStackVolume } from '../types/swarm-stacks.types';

import { openStackVolumes } from './stack-volumes.utils';

describe('openStackVolumes', () => {
  const volume = (key: string, more: Partial<SwarmStackVolume>): SwarmStackVolume => ({
    key,
    kind: 'volume',
    path: null,
    fromImage: false,
    perServer: false,
    services: ['web'],
    isNew: false,
    fixed: false,
    itemId: null,
    serverName: null,
    servers: ['i1'],
    question: null,
    kept: [],
    ...more,
  });

  it('asks about questions and about the server of new volumes', () => {
    const open = openStackVolumes([
      volume('known', {}),
      volume('new', { isNew: true }),
      volume('new-nowhere', { isNew: true, servers: [] }),
      volume('everywhere', { isNew: true, perServer: true }),
      volume('separate', { perServer: true, question: 'per_server' }),
      volume('renamed', { question: 'renamed' }),
    ]);

    expect(open.map(({ key }) => key)).toEqual(['new', 'separate', 'renamed']);
  });
});
