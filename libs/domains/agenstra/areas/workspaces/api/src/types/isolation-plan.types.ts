import type { HostIsolationCapabilitiesDto, IsolationLevel, IsolationResolution } from '@agenstra/containers-api';

/** What somebody chose for a new environment. */
export interface IsolationRequest {
  readonly isolationLevel?: IsolationLevel;
  readonly capabilityRevision?: string;
}

export interface CreationIsolationPlan {
  /** Fields for the agent manager. Of the request, only the level and the revision are trusted. */
  forward: {
    isolationLevel?: IsolationLevel;
    capabilityRevision?: string;
    isolationSelection?: Record<string, unknown>;
  };
  /** `null` for agent managers without isolation levels. */
  resolution: IsolationResolution | null;
  capabilities: HostIsolationCapabilitiesDto | null;
}

export interface CreatedEnvironment {
  id: string;
  name?: string;
  isolation?: { level?: IsolationLevel; selection?: { selectedBy?: string | null } | null };
}
