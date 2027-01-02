import { swarmVolume } from '../testing/container-swarms.testing';
import type { SwarmVolume } from '../types/container-swarm-volumes.types';

import { isDeletable, isMovable, isMoveCancellable } from './swarm-volumes.utils';

describe('what can be done with a volume', () => {
  const [copy] = swarmVolume().copies;
  const can = (over: Partial<SwarmVolume>) => {
    const volume = swarmVolume(over);

    return [isDeletable(volume), isMovable(volume), isMoveCancellable(volume)];
  };

  it.each<[string, Partial<SwarmVolume>, boolean[]]>([
    ['in use', {}, [false, true, false]],
    ['not used any more', { services: [] }, [true, true, false]],
    ['with old data on another server', { copies: [copy, { ...copy, state: 'retired' }] }, [true, true, false]],
    ['being deleted', { services: [], reason: 'deleting' }, [false, false, false]],
    ['never started and without a service', { services: [], placedAt: null, state: 'copying' }, [true, false, false]],
    ['on every server', { perServer: true }, [false, false, false]],
    ['taking over data', { state: 'copying', placedAt: null }, [false, true, false]],
    ['being moved', { state: 'moving' }, [false, true, true]],
    ['whose old server is locked', { state: 'moving', copies: [{ ...copy, state: 'retired' }] }, [false, true, false]],
  ])('%s', (_, over, expected) => {
    expect(can(over)).toEqual(expected);
  });
});
