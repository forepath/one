import type {
  CLIENT_EVENTS,
  CREATION_ISOLATION_EVENTS,
  ISOLATION_EVENTS,
} from '../constants/workspace-events.constants';

export type ClientEventType = (typeof CLIENT_EVENTS)[number];
export type IsolationEventType = (typeof ISOLATION_EVENTS)[number];
export type CreationIsolationEventType = (typeof CREATION_ISOLATION_EVENTS)[number];
