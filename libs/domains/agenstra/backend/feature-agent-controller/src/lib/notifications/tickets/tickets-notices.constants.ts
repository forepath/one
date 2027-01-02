import { type AgenstraNoticeRule, type NoticeData, noticeKey, textOf } from '@agenstra/notifications-api';

import type { TicketAutomationRunEventType } from './tickets-events.types';

const FAILED = new Set(['failed', 'timed_out']);
const RUN_KEY = noticeKey('ticket_automation_run.failed', 'ticketId');

function severityOfRun(data: NoticeData): 'success' | 'info' | 'warning' | 'danger' {
  const status = textOf(data, 'status');

  if (FAILED.has(status)) return 'danger';

  return status === 'succeeded' ? 'success' : status === 'escalated' ? 'warning' : 'info';
}

/** Notices in the consoles. Events that are not listed only go to webhooks. */
export const TICKETS_NOTICES = {
  'ticket_automation_run.completed': {
    severity: severityOfRun,
    params: [
      'id',
      'ticketId',
      'clientId',
      'agentId',
      'status',
      'phase',
      'failureCode',
      'iterationCount',
      'verificationPassed',
    ],
    audience: 'workspace',
    // A failure stays open until a later run for the same ticket succeeds
    resolveKey: (data) => (FAILED.has(textOf(data, 'status')) ? RUN_KEY(data) : null),
    resolves: (data) => (textOf(data, 'status') === 'succeeded' ? RUN_KEY(data) : null),
  },
} satisfies Partial<Record<TicketAutomationRunEventType, AgenstraNoticeRule>>;
