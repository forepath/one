import type { EventData, EventSeverity, EventNotice } from '@forepath/shared/backend/util-contributors';

import type { BillingNotificationEventType } from '../billing-notification.events';

/** Dependency states of the instance heartbeat (`healthy`, `degraded`, `unknown`, `not_applicable`). */
function dependencyHealthSeverity(data: EventData): EventSeverity {
  const status = String(data['currentStatus'] ?? '');

  if (status === 'healthy' || status === 'not_applicable') {
    return 'success';
  }

  return status === 'degraded' ? 'danger' : 'warning';
}

/** Messages in the consoles. Events that are not listed only go to webhooks. */
export const PLATFORM_NOTICES = {
  'application.dependency_health_changed': {
    audience: 'staff',
    severity: dependencyHealthSeverity,
    params: ['serviceName', 'dependency', 'previousStatus', 'currentStatus'],
  },
} satisfies Partial<Record<BillingNotificationEventType, EventNotice>>;
