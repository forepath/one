import type { Event } from './opencode-sdk.types';

export type OpencodeEventListener = (event: Event) => void;

/** Gets every event of a container, of all its sessions. */
export type OpencodeEventTap = (agentId: string, event: Event) => void;

export interface WorkerSubscription {
  listeners: Set<OpencodeEventListener>;
  abort: AbortController;
  started: Promise<void>;
}
