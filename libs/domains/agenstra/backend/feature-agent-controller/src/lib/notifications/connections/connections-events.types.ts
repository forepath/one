import type { CONNECTION_EVENTS } from './connections-events.constants';

export type ConnectionEventType = (typeof CONNECTION_EVENTS)[number];

/** Connection of the whole installation, to a build system or to Atlassian. */
export interface ConnectionEventRecord {
  id: string;
  kind: 'deployment' | 'atlassian';
  provider: string;
  lastTestStatus?: string | null;
  lastTestedAt?: string | Date | null;
}
