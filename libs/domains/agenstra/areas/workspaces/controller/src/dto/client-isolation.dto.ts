import type { IsolationLevel, IsolationLevelCapabilityDto } from '@agenstra/containers-api';
import type { WorkspaceIsolation } from '@agenstra/workspaces-api';

/** Which isolation levels the computer of a workspace offers. */
export class ClientIsolationSummaryDto implements WorkspaceIsolation {
  supported!: boolean;
  recommendedLevel!: IsolationLevel | null;
  availableLevels!: IsolationLevel[];
  levels!: Record<IsolationLevel, IsolationLevelCapabilityDto>;
  revision!: string | null;
  probedAt!: string | null;
  probing!: boolean;
  stale!: boolean;
}
