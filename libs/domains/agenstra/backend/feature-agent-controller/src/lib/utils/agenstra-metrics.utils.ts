import {
  DEPLOYMENT_RUN_CONCLUSIONS,
  EGRESS_DECISIONS,
  EGRESS_EVENT_KINDS,
  EGRESS_RULES,
} from '@forepath/agenstra/shared/util-opencode-config';
import { incrementCounter } from '@forepath/shared/backend/util-otel/metrics';

/** Meter of the agent controller domain metrics (gauges and counters). */
export const AGENSTRA_METER_NAME = 'forepath.agenstra';

/** Label value for anything outside a metric label allowlist (keeps label cardinality bounded). */
export const METRIC_LABEL_OTHER = 'other';

/**
 * Chat filter types the agent manager reports (`matchedFilter.type`), plus `unknown` when the manager sent none.
 * Custom or future filter types are reported as `other`.
 */
export const KNOWN_CHAT_FILTER_TYPES: readonly string[] = [
  'message-filters-incoming',
  'message-filters-outgoing',
  'incoming-example',
  'outgoing-example',
  'bidirectional-example',
  'noop',
  'unknown',
];

function normaliseLabel(value: string | null | undefined, allowed: readonly string[]): string {
  return value && allowed.includes(value) ? value : METRIC_LABEL_OTHER;
}

export function normaliseFilterTypeLabel(value: string | null | undefined): string {
  return normaliseLabel(value, KNOWN_CHAT_FILTER_TYPES);
}

/** Egress rule label: known rule, `none` when no rule applied, otherwise `other`. */
export function normaliseEgressRuleLabel(value: string | null | undefined): string {
  if (!value) {
    return 'none';
  }

  return normaliseLabel(value, EGRESS_RULES);
}

export function normaliseEgressKindLabel(value: string | null | undefined): string {
  return normaliseLabel(value, EGRESS_EVENT_KINDS);
}

export function normaliseEgressDecisionLabel(value: string | null | undefined): string {
  return normaliseLabel(value, EGRESS_DECISIONS);
}

/** Conclusion label of a completed deployment run (`none` when the provider reported none). */
export function normaliseDeploymentConclusionLabel(value: string | null | undefined): string {
  if (!value) {
    return 'none';
  }

  return normaliseLabel(value, DEPLOYMENT_RUN_CONCLUSIONS);
}

/** `agenstra.deployment_runs.completed{conclusion}` when a run leaves its active state. */
export function recordDeploymentRunCompleted(conclusion: string | null | undefined): void {
  incrementCounter(AGENSTRA_METER_NAME, 'agenstra.deployment_runs.completed', {
    conclusion: normaliseDeploymentConclusionLabel(conclusion),
  });
}

/** `agenstra.automation_runs.finished{status}` when a ticket automation run reaches a terminal status. */
export function recordAutomationRunFinished(status: string): void {
  incrementCounter(AGENSTRA_METER_NAME, 'agenstra.automation_runs.finished', { status });
}

/** `agenstra.task_runs.finished{status}` when an agent task run ends. */
export function recordAgentTaskRunFinished(status: string): void {
  incrementCounter(AGENSTRA_METER_NAME, 'agenstra.task_runs.finished', { status });
}
