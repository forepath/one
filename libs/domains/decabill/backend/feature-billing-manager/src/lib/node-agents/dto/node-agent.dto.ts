import type { NodeActionMode, NodeActionStatus } from '../entities/node-action.entity';
import type { NodeAgentStatus } from '../entities/node-agent.entity';

/** Node agent summary embedded in the service details (customers and admins). */
export interface NodeAgentSummaryDto {
  id: string;
  status: NodeAgentStatus;
  /** Enrolled, connected and heard from within the offline threshold. */
  online: boolean;
  agentVersion: string | null;
  /** Release of the bundle this API ships (agents on another version can be updated). */
  latestVersion: string | null;
  enrolledAt: string | null;
  lastSeenAt: string | null;
  identityRotatedAt: string | null;
}

export interface NodeActionDto {
  id: string;
  kind: string;
  mode: NodeActionMode;
  purpose: string;
  status: NodeActionStatus;
  createdAt: string;
  dispatchedAt: string | null;
  startedAt: string | null;
  finishedAt: string | null;
  exitCode: number | null;
  /** Admin only: error text and captured output (capped). */
  error?: string | null;
  stdout?: string;
  stderr?: string;
  truncated?: boolean;
}

export interface NodeAgentDetailDto extends NodeAgentSummaryDto {
  /** Admin only. */
  hostFacts?: Record<string, unknown> | null;
  /** Admin only. */
  listener?: {
    port: number | null;
    certificateFingerprint: string | null;
    lastProbeAt: string | null;
    lastProbeOk: boolean | null;
  };
  /** Admin only. */
  previousKeyPending?: boolean;
}

/** One page of a node agent's operations (newest first). */
export interface NodeActionPageDto {
  items: NodeActionDto[];
  total: number;
  page: number;
  pageSize: number;
}

export interface NodeAgentListItemDto extends NodeAgentSummaryDto {
  subscriptionItemId: string;
  hostname: string | null;
}

export interface NodeAgentListResponseDto {
  items: NodeAgentListItemDto[];
  total: number;
}

export interface NodeAgentProbeResponseDto {
  reachable: boolean;
  checkedAt: string;
  /** Client-safe reason when not reachable. */
  reason?: string;
}

export interface NodeAgentActionQueuedResponseDto {
  actionId: string;
}

export interface NodeAgentInstallResponseDto {
  nodeAgentId: string;
  /** Transport used to run the installer. */
  transport: 'ssh';
  exitCode: number | null;
}
