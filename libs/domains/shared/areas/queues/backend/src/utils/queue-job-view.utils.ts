import type { QueueJob, QueueJobFieldValue, QueueJobState } from '@forepath/queues-api';
import type { RegisteredJob } from '@forepath/shared/backend/util-queue';
import type { Job } from 'bullmq';

import { cleanErrorText } from './clean-error-text.utils';

const toIso = (time?: number): string | null => (time ? new Date(time).toISOString() : null);

/** Nothing but the fields that the job itself names as visible. */
function visibleFields(job: Job, registered?: RegisteredJob): Record<string, QueueJobFieldValue> {
  const data = (job.data ?? {}) as Record<string, unknown>;
  const fields: Record<string, QueueJobFieldValue> = {};

  for (const field of registered?.definition.visible ?? []) {
    const value = data[field];

    if (value === null || ['string', 'number', 'boolean'].includes(typeof value)) {
      fields[field] = value as QueueJobFieldValue;
    }
  }

  return fields;
}

export function toQueueJob(job: Job, state: QueueJobState, registered?: RegisteredJob): QueueJob {
  const isFinished = state === 'completed' || state === 'failed';
  const finishedOn = isFinished ? job.finishedOn : undefined;

  return {
    id: String(job.id),
    queue: job.queueName,
    name: registered?.definition.name ?? job.name,
    kind: registered?.kind ?? 'run',
    state,
    attemptsMade: job.attemptsMade,
    maxAttempts: job.opts?.attempts ?? 1,
    createdAt: new Date(job.timestamp).toISOString(),
    dueAt: state === 'delayed' ? toIso(job.timestamp + (job.delay ?? 0)) : null,
    startedAt: toIso(job.processedOn),
    finishedAt: toIso(finishedOn),
    durationMs: finishedOn && job.processedOn ? finishedOn - job.processedOn : null,
    error: cleanErrorText(job.failedReason),
    fields: visibleFields(job, registered),
  };
}
