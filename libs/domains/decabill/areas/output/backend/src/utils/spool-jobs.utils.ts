import { type SpoolJob, SpoolJobStatus } from '@decabill/output-api';
import { HttpException } from '@nestjs/common';

import type { SpoolJobEntity } from '../entities/spool-job.entity';

const toIso = (date: Date | null | undefined): string | null => date?.toISOString() ?? null;

export function toSpoolJob(job: SpoolJobEntity): SpoolJob {
  const externalLetterId = job.payload?.['externalLetterId'];

  return {
    id: job.id,
    kind: job.kind,
    status: job.status,
    outputTarget: job.outputTarget,
    title: job.title,
    documentType: job.documentType ?? null,
    documentId: job.documentId ?? null,
    attempts: job.attempts,
    error: job.error ?? null,
    hasFile: job.status === SpoolJobStatus.COMPLETED && Boolean(job.fileName),
    fileName: job.fileName ?? null,
    fileSize: job.fileSize ?? null,
    externalLetterId: typeof externalLetterId === 'string' ? externalLetterId : null,
    canRetry: job.status === SpoolJobStatus.FAILED,
    canCancel: job.status === SpoolJobStatus.QUEUED,
    createdByUserId: job.createdByUserId ?? null,
    createdAt: job.createdAt.toISOString(),
    startedAt: toIso(job.startedAt),
    finishedAt: toIso(job.finishedAt),
  };
}

/** The text that people read, for errors of routes as well. */
export function describeSpoolError(error: unknown): string {
  if (!(error instanceof HttpException)) return error instanceof Error ? error.message : 'Unknown error';

  const response = error.getResponse();
  const message =
    typeof response === 'object' && response && 'message' in response
      ? (response as { message: unknown }).message
      : error.message;

  return Array.isArray(message) ? message.join('; ') : String(message);
}

/** Whether another attempt would only fail again. Answers with 4xx do, except for a timeout and too many requests. */
export function endsSpoolJob(error: unknown): boolean {
  if (!(error instanceof HttpException)) return false;

  const status = error.getStatus();

  return status >= 400 && status < 500 && status !== 408 && status !== 429;
}
