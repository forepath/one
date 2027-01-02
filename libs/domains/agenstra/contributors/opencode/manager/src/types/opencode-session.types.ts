export interface OpenCodeSessionKey {
  agentId: string;
  containerId: string;
  resumeSessionSuffix?: string;
}

export type PendingInteractionKind = 'permission' | 'question';

/** What OpenCode waits for, until somebody answers. */
export interface PendingInteraction {
  agentId: string;
  sessionId: string;
  kind: PendingInteractionKind;
}
