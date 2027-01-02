import {
  isPermanentSpoolError,
  type NewSpoolJob,
  permanentSpoolError,
  type SpooledJob,
  type SpoolOutput,
  type SpoolKindHandler,
  SpoolJobStatus,
} from '@decabill/output-api';
import { AUDIT_LOGS, type AuditLogsApi } from '@decabill/platform-api';
import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import type { SettingsOf } from '@forepath/shared/backend/util-settings-overrides';
import { BadRequestException, Inject, Injectable, Logger, NotFoundException, Optional } from '@nestjs/common';

import { OUTPUT_SETTINGS } from '../constants/output.settings';
import { SPOOLER_QUEUE } from '../constants/spooler-queue.tokens';
import {
  FINISHED_SPOOL_JOB_STATUSES,
  SPOOL_COORDINATOR_BATCH,
  SPOOL_ERROR_MAX_LENGTH,
  SPOOL_JOB_MAX_ATTEMPTS,
  SPOOL_OUTPUT_MAX_BYTES,
  SPOOL_STALE_PROCESSING_MS,
  SPOOL_STALE_QUEUED_MS,
  SPOOL_TITLE_MAX_LENGTH,
} from '../constants/spooler.constants';
import type { SpoolJobEntity } from '../entities/spool-job.entity';
import { SpoolJobsRepository } from '../repositories/spool-jobs.repository';
import type { SpoolJobEventType, SpoolJobFailureCode } from '../types/output-events.types';
import type { SpoolJobFilter, SpoolJobVisibility } from '../types/spool-job-visibility.types';
import type { SpoolerQueue } from '../types/spooler-queue.types';
import { referenceOfJob } from '../utils/document-references.utils';
import { countFinishedSpoolJob } from '../utils/output-metrics.utils';
import { describeSpoolError, endsSpoolJob } from '../utils/spool-jobs.utils';

import { OutputEventsService } from './output-events.service';
import { SpoolKindsService } from './spool-kinds.service';

const DAY_MS = 86_400_000;

/**
 * Creates, prints and sends in the background. A job is saved first and then given to the queue. Finished jobs and
 * their files are deleted after the time in the settings.
 */
@Injectable()
export class SpoolerService {
  private readonly logger = new Logger(SpoolerService.name);

  constructor(
    private readonly repository: SpoolJobsRepository,
    private readonly kinds: SpoolKindsService,
    private readonly events: OutputEventsService,
    @Inject(AUDIT_LOGS) private readonly auditLog: AuditLogsApi,
    @Inject(OUTPUT_SETTINGS.token) private readonly settings: SettingsOf<typeof OUTPUT_SETTINGS>,
    @Optional() @Inject(SPOOLER_QUEUE) private readonly queue?: SpoolerQueue,
  ) {}

  /** Creates a job of the current tenant. `repair` adds it again if the queue has lost it. */
  async create(params: NewSpoolJob): Promise<SpoolJobEntity> {
    if (!this.kinds.find(params.kind)) {
      throw new BadRequestException(`Spool job kind ${params.kind} is not available`);
    }

    const job = await this.repository.create({
      kind: params.kind,
      status: SpoolJobStatus.QUEUED,
      outputTarget: params.outputTarget,
      title: params.title.slice(0, SPOOL_TITLE_MAX_LENGTH),
      payload: params.payload,
      documentType: params.documentType ?? null,
      documentId: params.documentId ?? null,
      createdByUserId: params.createdByUserId ?? null,
      attempts: 0,
    });

    await this.enqueue(job);

    return job;
  }

  async list(filter: SpoolJobFilter): Promise<{ items: SpoolJobEntity[]; total: number }> {
    return await this.repository.list(filter);
  }

  async get(id: string): Promise<SpoolJobEntity> {
    return await this.repository.getById(id);
  }

  async countByStatus(visibility?: SpoolJobVisibility): Promise<Partial<Record<SpoolJobStatus, number>>> {
    return await this.repository.countByStatus(visibility);
  }

  async getOutput(id: string): Promise<SpoolOutput<Buffer>> {
    const job = await this.repository.getById(id);

    if (job.status !== SpoolJobStatus.COMPLETED || !job.fileName) {
      throw new NotFoundException('This spool job has no file');
    }

    const content = await this.repository.readOutput(id);

    if (!content) {
      throw new NotFoundException('The file of this spool job is no longer available');
    }

    return { content, fileName: job.fileName, contentType: job.contentType ?? 'application/octet-stream' };
  }

  /** Cancels a job that has not started yet. A document that it would have sent is open again. */
  async cancel(id: string, adminUserId?: string): Promise<SpoolJobEntity> {
    const job = await this.repository.getById(id);

    if (!(await this.repository.cancelQueued(id))) {
      throw new BadRequestException('Only queued spool jobs can be cancelled');
    }

    await this.kinds.findHandler(job.kind)?.onAbandoned?.(job, 'cancelled');
    await this.log(job, 'spool_job.cancel', 'info', `Cancelled spool job: ${job.title}`, { adminUserId });

    const cancelled = await this.repository.getById(id);

    this.publishFinished('spool_job.canceled', cancelled ?? job, SpoolJobStatus.CANCELLED);

    return cancelled;
  }

  /** Runs a failed job again, with all its attempts. */
  async retry(id: string, adminUserId?: string): Promise<SpoolJobEntity> {
    const job = await this.repository.getById(id);

    if (job.status !== SpoolJobStatus.FAILED) {
      throw new BadRequestException('Only failed spool jobs can be retried');
    }

    const payload = (await this.kinds.findHandler(job.kind)?.prepareRetry?.(job)) ?? job.payload;

    if (!(await this.repository.requeueFailed(id, payload))) {
      throw new BadRequestException('Only failed spool jobs can be retried');
    }

    await this.log(job, 'spool_job.retry', 'info', `Retried spool job: ${job.title}`, { adminUserId });

    const requeued = await this.repository.getById(id);

    await this.enqueue(requeued);

    return requeued;
  }

  /** For the queue, in the tenant of the job. Only throws when the queue should try again. */
  async execute(id: string, attempt: { attemptsMade: number; maxAttempts: number }): Promise<void> {
    const pending = await this.repository.findById(id);

    if (!pending || pending.tenantId !== getRequiredTenantId()) {
      this.logger.warn(`Spool job ${id} not found in the job's tenant; skipping`);

      return;
    }

    const job = await this.repository.startProcessing(id);

    if (!job) return;

    const handler = this.kinds.findHandler(job.kind);

    if (!handler) {
      await this.fail(job, `No handler for spool job kind ${job.kind}`, true, 'no_handler');

      return;
    }

    try {
      await this.runAndSave(job, handler);
    } catch (error) {
      const isPermanent = isPermanentSpoolError(error) || endsSpoolJob(error);
      const isLast = attempt.attemptsMade + 1 >= Math.min(attempt.maxAttempts, SPOOL_JOB_MAX_ATTEMPTS);
      const isFinal = isPermanent || isLast;

      await this.fail(job, describeSpoolError(error), isFinal, isPermanent ? 'permanent_error' : 'retries_exhausted');

      if (!isFinal) throw error;
    }
  }

  /**
   * Adds jobs to the queue that it has lost, and deletes old ones. Covers all tenants. The queue leaves out jobs that
   * it still knows.
   */
  async repair(now: Date = new Date()): Promise<{ requeued: number; purged: number }> {
    const stale = await this.repository.listStale(
      new Date(now.getTime() - SPOOL_STALE_QUEUED_MS),
      new Date(now.getTime() - SPOOL_STALE_PROCESSING_MS),
      SPOOL_COORDINATOR_BATCH,
    );

    for (const job of stale) {
      await this.repository.touch(job.id);
      await this.enqueue(job);
    }

    const purged = await this.repository.purgeFinishedBefore(
      new Date(now.getTime() - this.settings.retentionDays * DAY_MS),
      FINISHED_SPOOL_JOB_STATUSES,
    );

    if (stale.length > 0 || purged > 0) {
      this.logger.log(`Spooler: re-enqueued ${stale.length} job(s), purged ${purged} finished job(s)`);
    }

    return { requeued: stale.length, purged };
  }

  private async runAndSave(job: SpoolJobEntity, handler: SpoolKindHandler<Buffer>): Promise<void> {
    const { output = null, payload } = await handler.run(job);

    if (output && output.content.length > SPOOL_OUTPUT_MAX_BYTES) {
      throw permanentSpoolError('The generated file is too large to keep');
    }

    await this.repository.complete(job.id, output, payload ? { payload: { ...job.payload, ...payload } } : {});
    await this.log(job, 'spool_job.complete', 'info', `Completed spool job: ${job.title}`, { attempts: job.attempts });
    this.publishFinished('spool_job.completed', job, SpoolJobStatus.COMPLETED);
  }

  private async fail(
    job: SpoolJobEntity,
    message: string,
    isFinal: boolean,
    errorCode: SpoolJobFailureCode,
  ): Promise<void> {
    const error = message.slice(0, SPOOL_ERROR_MAX_LENGTH);

    if (!(await this.repository.recordFailure(job.id, error, isFinal))) return;

    if (!isFinal) {
      this.logger.warn(`Spool job ${job.id} (${job.kind}) attempt ${job.attempts} failed, retrying: ${error}`);

      return;
    }

    await this.release(job);
    await this.log(job, 'spool_job.fail', 'error', `Spool job failed: ${job.title}`, { error, attempts: job.attempts });
    // The error text stays in the job and the audit log
    this.publishFinished('spool_job.failed', job, SpoolJobStatus.FAILED, errorCode);
  }

  private async release(job: SpooledJob): Promise<void> {
    try {
      await this.kinds.findHandler(job.kind)?.onAbandoned?.(job, 'failed');
    } catch (error) {
      this.logger.error(`Spool job ${job.id}: cleanup after failure failed: ${describeSpoolError(error)}`);
    }
  }

  private publishFinished(
    type: SpoolJobEventType,
    job: SpoolJobEntity,
    status: SpoolJobStatus,
    errorCode: SpoolJobFailureCode | null = null,
  ): void {
    countFinishedSpoolJob(status, job.tenantId);
    this.events.publishSpoolJob(type, job, { status, finishedAt: job.finishedAt ?? new Date(), errorCode });
  }

  private async enqueue(job: SpoolJobEntity): Promise<void> {
    if (!this.queue) {
      this.logger.warn(`No spooler queue available; job ${job.id} stays queued`);

      return;
    }

    try {
      await this.queue.enqueue({ spoolJobId: job.id, tenantId: job.tenantId });
    } catch (error) {
      this.logger.warn(`Failed to enqueue spool job ${job.id}: ${describeSpoolError(error)}`);
    }
  }

  private async log(
    job: SpoolJobEntity,
    process: string,
    level: 'info' | 'error',
    message: string,
    context: Record<string, unknown>,
  ): Promise<void> {
    await this.auditLog.log({
      process,
      level,
      message,
      ...referenceOfJob(job.documentType, job.documentId),
      context: {
        spoolJobId: job.id,
        kind: job.kind,
        ...(job.documentType === 'dunning_notice' ? { noticeId: job.documentId } : {}),
        ...context,
      },
    });
  }
}
