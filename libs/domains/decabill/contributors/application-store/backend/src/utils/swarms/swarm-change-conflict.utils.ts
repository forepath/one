import type { SwarmChangeConflictReason } from '../../types/app-store-swarm-changes.types';
/** Somebody else was faster; nothing was saved. */
export class SwarmChangeConflict extends Error {
  constructor(
    readonly reason: SwarmChangeConflictReason,
    readonly fqdn?: string,
  ) {
    super(reason);
  }
}
