import type { SwarmVolume } from '../types/container-swarm-volumes.types';

/** Never started, and no service is left that could: whatever it waits for, only deleting it leads on. */
function isAbandoned({ services, placedAt }: SwarmVolume): boolean {
  return services.length === 0 && !placedAt;
}

/** Nobody uses it, or it left old data on another server. The API looks closer. */
export function isDeletable(volume: SwarmVolume): boolean {
  const { services, copies, state, reason } = volume;

  return (
    reason !== 'deleting' &&
    (isAbandoned(volume) ||
      (state !== 'moving' &&
        state !== 'copying' &&
        (services.length === 0 || copies.some((copy) => copy.state === 'retired'))))
  );
}

/** Also while a move or a decision waits for a server that is gone. */
export function isMovable(volume: SwarmVolume): boolean {
  const { placedAt, perServer, state, reason } = volume;

  return !isAbandoned(volume) && !perServer && reason !== 'deleting' && (!!placedAt || state === 'copying');
}

/** As long as the data on the old server is not locked. */
export function isMoveCancellable(volume: SwarmVolume): boolean {
  const { state, itemId, copies } = volume;

  if (isAbandoned(volume)) return false;

  return state === 'moving' && !!itemId && !copies.some((copy) => copy.itemId === itemId && copy.state === 'retired');
}
