import type { LiveAccess, LiveViewer } from '@forepath/shared/backend/util-live';
import { Inject, Injectable } from '@nestjs/common';

import { QUEUES_ACCESS } from '../constants/queues.tokens';
import type { QueuesAccess } from '../types/queues-area.types';

/** Whoever may open the page also learns about its changes. Nobody else has a part in it. */
@Injectable()
export class QueuesLiveAccess implements LiveAccess {
  constructor(@Inject(QUEUES_ACCESS) private readonly access: QueuesAccess) {}

  canReadAll(viewer: LiveViewer): boolean {
    return this.access.canWatch(viewer);
  }

  async readersOf(): Promise<ReadonlyMap<string, readonly string[]>> {
    return new Map();
  }
}
