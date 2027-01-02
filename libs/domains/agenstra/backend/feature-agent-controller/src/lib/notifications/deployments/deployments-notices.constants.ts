import { type AgenstraNoticeRule, type NoticeData, noticeKey, textOf } from '@agenstra/notifications-api';

import type { DeploymentEventType } from './deployments-events.types';

const FAILED = new Set(['failure', 'timed_out']);
const RUN_KEY = noticeKey('deployment_run.failed', 'workflowId');

function severityOfRun(data: NoticeData): 'success' | 'info' | 'warning' | 'danger' {
  const conclusion = textOf(data, 'conclusion');

  if (FAILED.has(conclusion)) return 'danger';

  return conclusion === 'success' ? 'success' : conclusion === 'cancelled' ? 'warning' : 'info';
}

/** Notices in the consoles. Events that are not listed only go to webhooks. */
export const DEPLOYMENTS_NOTICES = {
  'deployment_run.completed': {
    severity: severityOfRun,
    params: ['id', 'clientId', 'workflowId', 'workflowName', 'agentId', 'status', 'conclusion', 'triggeredBy'],
    audience: { initiator: 'triggeredByUserId' },
    // A failure stays open until a later run of the same workflow succeeds
    resolveKey: (data) => (FAILED.has(textOf(data, 'conclusion')) ? RUN_KEY(data) : null),
    resolves: (data) => (textOf(data, 'conclusion') === 'success' ? RUN_KEY(data) : null),
  },
} satisfies Partial<Record<DeploymentEventType, AgenstraNoticeRule>>;
