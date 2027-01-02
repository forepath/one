import type { CLIENT_EVENTS, ISOLATION_EVENTS, CREATION_ISOLATION_EVENTS } from './workspaces-events.constants';

export type ClientEventType = (typeof CLIENT_EVENTS)[number];
export type IsolationEventType = (typeof ISOLATION_EVENTS)[number];
export type CreationIsolationEventType = (typeof CREATION_ISOLATION_EVENTS)[number];

/** What the host of a workspace can run has changed. */
export interface IsolationChange {
  clientId: string;
  clientName?: string | null;
  level: 'standard' | 'sandboxed' | 'sandboxed-kvm' | 'microvm';
  runtime: string;
  previousState?: string | null;
  state: string;
  reasonCode?: string | null;
  recommendedLevel?: string | null;
  revision: string;
  probedAt?: string | null;
}

/** Somebody chose a weaker isolation than the recommended one for a new environment. */
export interface IsolationOverride {
  agentId: string;
  agentName?: string | null;
  automaticSelection: string;
  effectiveSelection: string;
  selectedBy?: string | null;
  capabilityRevision?: string | null;
}

/** The container of a new environment with gVisor or a virtual machine did not start. A weaker one is never tried. */
export interface SandboxCreationFailure {
  agentName: string;
  isolationLevel: 'sandboxed' | 'sandboxed-kvm' | 'microvm';
  runtime: string;
  error: string;
  occurredAt: string;
}
