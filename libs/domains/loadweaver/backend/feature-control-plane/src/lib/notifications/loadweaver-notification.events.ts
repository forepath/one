/** Webhook events Loadweaver publishes (3.18 alert delivery, 3.19 apply results, 3.26 updates). */
export const LOADWEAVER_NOTIFICATION_EVENTS = [
  'alert.firing',
  'alert.resolved',
  'alert.acknowledged',
  'plan.applied',
  'plan.rolled_back',
  'plan.rollback_failed',
  // Failed before anything was applied (the backups before an app update, P1).
  'plan.failed',
  // Update rollout (3.26): releases, update plans and their outcome.
  'update.available',
  'update.planned',
  'update.paused',
  'update.completed',
  'update.rolled_back',
  'update.rollback_failed',
] as const;
export type LoadweaverNotificationEvent = (typeof LOADWEAVER_NOTIFICATION_EVENTS)[number];

/**
 * The webhook event of a plan / rollout outcome: statuses use kebab-case (`rolled-back`), webhook event types the
 * shared `snake_case` convention (`plan.rolled_back`, see `WEBHOOK_EVENT_TYPE_PATTERN`).
 */
export function loadweaverOutcomeEvent<P extends 'plan' | 'update', S extends string>(
  resource: P,
  status: S,
): LoadweaverNotificationEvent {
  return `${resource}.${status.replace(/-/g, '_')}` as LoadweaverNotificationEvent;
}

/** Email events (templates in `../templates`). */
export const LOADWEAVER_EMAIL_EVENTS = ['alert.firing', 'alert.resolved'] as const;

/** The control plane's job queue: notification deliveries and their retention. */
export const LOADWEAVER_QUEUE_NAME = 'loadweaver-control-plane';
