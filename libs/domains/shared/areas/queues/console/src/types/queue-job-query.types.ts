import type { QueueJobState } from '@forepath/queues-api';

export interface QueueJobQuery {
  queue: string;
  state: QueueJobState | null;
  /** Name of the job or a part of it. */
  name: string;
  limit: number;
  offset: number;
}
