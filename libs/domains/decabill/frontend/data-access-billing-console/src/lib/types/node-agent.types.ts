/** Node agent of a service (see docs: features/node-agent.md). */
export type NodeAgentStatus = 'awaiting_enrollment' | 'enrolled' | 'revoked';

export type NodeActionStatus =
  | 'queued'
  | 'dispatched'
  | 'running'
  | 'succeeded'
  | 'failed'
  | 'timed_out'
  | 'expired'
  | 'canceled';

export interface NodeAgentSummary {
  id: string;
  status: NodeAgentStatus;
  online: boolean;
  agentVersion: string | null;
  latestVersion: string | null;
  enrolledAt: string | null;
  lastSeenAt: string | null;
  identityRotatedAt: string | null;
}

export interface NodeAction {
  id: string;
  kind: string;
  mode: 'durable' | 'interactive';
  purpose: string;
  status: NodeActionStatus;
  createdAt: string;
  dispatchedAt: string | null;
  startedAt: string | null;
  finishedAt: string | null;
  exitCode: number | null;
  /** Admin only. */
  error?: string | null;
  stdout?: string;
  stderr?: string;
  truncated?: boolean;
}

export interface NodeAgentDetail extends NodeAgentSummary {
  hostFacts?: Record<string, unknown> | null;
  listener?: {
    port: number | null;
    certificateFingerprint: string | null;
    lastProbeAt: string | null;
    lastProbeOk: boolean | null;
  };
  previousKeyPending?: boolean;
}

/** One page of operations (newest first). */
export interface NodeActionPage {
  items: NodeAction[];
  total: number;
  page: number;
  pageSize: number;
}

export interface NodeAgentProbeResult {
  reachable: boolean;
  checkedAt: string;
  reason?: string;
}

export interface NodeAgentInstallResult {
  nodeAgentId: string;
  transport: 'ssh';
  exitCode: number | null;
}
