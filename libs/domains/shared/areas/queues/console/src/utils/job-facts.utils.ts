import type { QueueJobDetails } from '@forepath/queues-api';
import { fpcFormatDateTime, type FpcKeyValueItem } from '@forepath/shared/frontend/ui-components';

import { jobStateLabel } from '../labels/job-state.labels';

import { formatElapsedTime } from './elapsed-time.utils';

/** What the details of a job show, including the fields that the job names as visible. */
export function toJobFacts(job: QueueJobDetails | null, locale: string): FpcKeyValueItem[] {
  if (!job) return [];

  return [
    { key: 'state', label: $localize`:@@queues-colState:State`, value: jobStateLabel(job.state).label },
    {
      key: 'attempts',
      label: $localize`:@@queues-colAttempts:Attempts`,
      value: `${job.attemptsMade} / ${job.maxAttempts}`,
    },
    { key: 'created', label: $localize`:@@queues-created:Created`, value: fpcFormatDateTime(job.createdAt, locale) },
    ...(job.dueAt
      ? [{ key: 'due', label: $localize`:@@queues-due:Due`, value: fpcFormatDateTime(job.dueAt, locale) }]
      : []),
    { key: 'started', label: $localize`:@@queues-colStart:Start`, value: fpcFormatDateTime(job.startedAt, locale) },
    {
      key: 'duration',
      label: $localize`:@@queues-colDuration:Duration`,
      value: formatElapsedTime(job.durationMs, locale),
    },
    ...Object.entries(job.fields).map(([field, value]) => ({ key: `field:${field}`, label: field, value, mono: true })),
    { key: 'id', label: $localize`:@@queues-jobId:ID`, value: job.id, mono: true },
  ];
}
