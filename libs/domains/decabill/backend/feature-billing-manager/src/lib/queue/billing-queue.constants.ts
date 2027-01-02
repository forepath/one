import { defineQueues, type QueueDefinition, type RetiredSchedule } from '@forepath/shared/backend';

/**
 * Queues of the billing manager with their jobs at the same time per worker. Each one can be changed with
 * `QUEUE_WORKER_CONCURRENCY_<QUEUE>`. Work that waits for others has its own queue, so that it never holds up the rest.
 */
export const BILLING_QUEUES = defineQueues([
  /** Looks for work and hands it out, so that no slow job delays a schedule. */
  { name: 'schedule', concurrency: 3 },
  { name: 'emails', concurrency: 5 },
  { name: 'webhooks', concurrency: 10 },
  /** Recurring charges, invoices, dunning and prices. */
  { name: 'billing', concurrency: 5 },
  /** Payment providers. */
  { name: 'payments', concurrency: 3 },
  /** Servers of customers, from the order to the deletion. */
  { name: 'services', concurrency: 10 },
  { name: 'deadlines', concurrency: 3 },
  /** Documents that are created, sent, printed or exported. */
  { name: 'output', concurrency: 3 },
  { name: 'accounting', concurrency: 2 },
  { name: 'metering', concurrency: 5 },
  { name: 'maintenance', concurrency: 2 },
  /** Jobs of contributors wait for servers of customers, which may not answer. */
  { name: 'contributors', concurrency: 10 },
  /** Receivers of alerts belong to customers and may never answer. */
  { name: 'alerts', concurrency: 5 },
]);

/** Queues of the previous release. `billing` held nearly everything; jobs that still wait there are processed. */
export const BILLING_LEGACY_QUEUES: readonly QueueDefinition[] = [
  { name: 'billing' },
  { name: 'billing-contributors' },
  { name: 'billing-alerts' },
];

/** Schedules of earlier releases that must not fire any more. */
export const BILLING_RETIRED_SCHEDULES: readonly RetiredSchedule[] = [
  // "Cloud-Init configs" became "Scripts".
  { name: 'cloud-init-payload-cleanup.coordinator', scheduleId: 'coordinator.cloud-init-payload-cleanup' },
];
