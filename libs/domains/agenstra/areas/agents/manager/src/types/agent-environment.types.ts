import type { AgentPolicyPart, EnvironmentProgressRun } from '@agenstra/agents-api';
import type { AgentEnvironmentChange } from '@forepath/agenstra/backend/util-contributor-host';

/** One run that applies a configuration. */
export interface ConfigurationRun {
  agentId: string;
  agentName: string;
  /** Only there when the container has to restart or is replaced. */
  progress?: EnvironmentProgressRun;
}

export interface ContainerVariables extends Pick<AgentEnvironmentChange, 'secrets' | 'variables'> {
  policy: AgentPolicyPart;
}

export type ContainerChange =
  | { ok: true; containerId: string; change: 'none' | 'restarted' | 'replaced' }
  | { ok: false; error: string };
