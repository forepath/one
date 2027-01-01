import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Brackets, In, LessThan, Repository, type SelectQueryBuilder, type WhereExpressionBuilder } from 'typeorm';

import { SpoolJobOutputEntity } from './entities/spool-job-output.entity';
import { SpoolJobEntity } from './entities/spool-job.entity';
import { SPOOL_SEND_NON_INVOICE_DOCUMENT_TYPES, type SpoolJobVisibility } from './spool-job-scopes.util';
import { SpoolJobKind, SpoolJobStatus } from './spooler.constants';

export interface SpoolJobListFilter {
  status?: SpoolJobStatus;
  kind?: SpoolJobKind;
  documentType?: string;
  documentId?: string;
  /** Token callers only: hides jobs of domains the token holds no scopes for. */
  visibility?: SpoolJobVisibility;
  limit: number;
  offset: number;
}

@Injectable()
export class SpoolJobsRepository {
  constructor(
    @InjectRepository(SpoolJobEntity)
    private readonly jobs: Repository<SpoolJobEntity>,
    @InjectRepository(SpoolJobOutputEntity)
    private readonly outputs: Repository<SpoolJobOutputEntity>,
  ) {}

  async create(dto: Partial<SpoolJobEntity>): Promise<SpoolJobEntity> {
    return await this.jobs.save(this.jobs.create({ ...dto, tenantId: getRequiredTenantId() }));
  }

  /** Job of the current tenant. */
  async findByIdOrThrow(id: string): Promise<SpoolJobEntity> {
    const job = await this.jobs.findOne({ where: { id, tenantId: getRequiredTenantId() } });

    if (!job) {
      throw new NotFoundException('Spool job not found');
    }

    return job;
  }

  /** Worker lookup: the job's tenant is checked by the caller against the job payload's tenant. */
  async findById(id: string): Promise<SpoolJobEntity | null> {
    return await this.jobs.findOne({ where: { id } });
  }

  async list(filter: SpoolJobListFilter): Promise<{ items: SpoolJobEntity[]; total: number }> {
    const query = this.tenantJobs(filter.visibility);

    if (filter.status) query.andWhere('job.status = :status', { status: filter.status });

    if (filter.kind) query.andWhere('job.kind = :kind', { kind: filter.kind });

    if (filter.documentType) query.andWhere('job.document_type = :documentType', { documentType: filter.documentType });

    if (filter.documentId) query.andWhere('job.document_id = :documentId', { documentId: filter.documentId });

    const [items, total] = await query
      .orderBy('job.createdAt', 'DESC')
      .take(filter.limit)
      .skip(filter.offset)
      .getManyAndCount();

    return { items, total };
  }

  /** Counts per status of the current tenant (Spooler page header, action center). */
  async countByStatus(visibility?: SpoolJobVisibility): Promise<Record<string, number>> {
    const rows = await this.tenantJobs(visibility)
      .select('job.status', 'status')
      .addSelect('COUNT(*)', 'count')
      .groupBy('job.status')
      .getRawMany<{ status: string; count: string }>();

    return Object.fromEntries(rows.map((row) => [row.status, Number(row.count)]));
  }

  /** Jobs of the current tenant, limited to the visibility of a token (see `SpoolJobVisibility`). */
  private tenantJobs(visibility?: SpoolJobVisibility): SelectQueryBuilder<SpoolJobEntity> {
    const query = this.jobs
      .createQueryBuilder('job')
      .where('job.tenant_id = :tenantId', { tenantId: getRequiredTenantId() });

    return visibility ? query.andWhere(new Brackets((where) => applySpoolJobVisibility(where, visibility))) : query;
  }

  /**
   * Moves a job into processing (first run, BullMQ retry or a crashed worker's job). Resolves the updated row, or
   * `null` when the job is finished / cancelled meanwhile.
   */
  async startProcessing(id: string): Promise<SpoolJobEntity | null> {
    const result = await this.jobs
      .createQueryBuilder()
      .update(SpoolJobEntity)
      .set({ status: SpoolJobStatus.PROCESSING, attempts: () => 'attempts + 1', startedAt: new Date(), error: null })
      .where('id = :id', { id })
      .andWhere('status IN (:...statuses)', { statuses: [SpoolJobStatus.QUEUED, SpoolJobStatus.PROCESSING] })
      .execute();

    return (result.affected ?? 0) === 1 ? await this.findById(id) : null;
  }

  async complete(
    id: string,
    output: { content: Buffer; fileName: string; contentType: string } | null,
    extra: Partial<Pick<SpoolJobEntity, 'payload'>> = {},
  ): Promise<void> {
    await this.jobs.manager.transaction(async (manager) => {
      if (output) {
        await manager.getRepository(SpoolJobOutputEntity).save({ jobId: id, content: output.content });
      }

      await manager.getRepository(SpoolJobEntity).update(
        { id, status: SpoolJobStatus.PROCESSING },
        {
          status: SpoolJobStatus.COMPLETED,
          finishedAt: new Date(),
          error: null,
          ...(output
            ? { fileName: output.fileName, contentType: output.contentType, fileSize: output.content.length }
            : {}),
          ...extra,
        },
      );
    });
  }

  /** Records a failed attempt; `final` ends the job, otherwise it waits for the next retry. */
  async recordFailure(id: string, error: string, final: boolean): Promise<boolean> {
    const result = await this.jobs.update(
      { id, status: SpoolJobStatus.PROCESSING },
      final
        ? { status: SpoolJobStatus.FAILED, error, finishedAt: new Date() }
        : { status: SpoolJobStatus.QUEUED, error },
    );

    return (result.affected ?? 0) === 1;
  }

  /** Cancels a job that has not started yet. */
  async cancelQueued(id: string): Promise<boolean> {
    const result = await this.jobs.update(
      { id, tenantId: getRequiredTenantId(), status: SpoolJobStatus.QUEUED },
      { status: SpoolJobStatus.CANCELLED, finishedAt: new Date() },
    );

    return (result.affected ?? 0) === 1;
  }

  /** Puts a failed job back into the queue (fresh attempt budget). */
  async requeueFailed(id: string, payload: Record<string, unknown>): Promise<boolean> {
    const result = await this.jobs.update(
      { id, tenantId: getRequiredTenantId(), status: SpoolJobStatus.FAILED },
      { status: SpoolJobStatus.QUEUED, attempts: 0, error: null, finishedAt: null, startedAt: null, payload },
    );

    return (result.affected ?? 0) === 1;
  }

  async readOutput(id: string): Promise<Buffer | null> {
    const output = await this.outputs.findOne({ where: { jobId: id } });

    return output?.content ?? null;
  }

  /** Jobs whose queue entry may be lost (coordinator), across tenants. */
  async findStale(queuedBefore: Date, processingBefore: Date, limit: number): Promise<SpoolJobEntity[]> {
    const queued = await this.jobs.find({
      where: { status: SpoolJobStatus.QUEUED, updatedAt: LessThan(queuedBefore) },
      order: { updatedAt: 'ASC' },
      take: limit,
    });
    const processing = await this.jobs.find({
      where: { status: SpoolJobStatus.PROCESSING, updatedAt: LessThan(processingBefore) },
      order: { updatedAt: 'ASC' },
      take: limit,
    });

    return [...queued, ...processing];
  }

  /** Touches a re-enqueued job so the coordinator does not pick it again right away. */
  async touch(id: string): Promise<void> {
    await this.jobs.update({ id }, { updatedAt: new Date() });
  }

  /** Removes finished jobs (and their files) older than the retention period, across tenants. */
  async purgeFinishedBefore(before: Date, statuses: readonly SpoolJobStatus[]): Promise<number> {
    const result = await this.jobs.delete({ status: In([...statuses]), updatedAt: LessThan(before) });

    return result.affected ?? 0;
  }
}

/** `(kind IN visible kinds) OR (visible document sends)`; nothing visible matches no row. */
function applySpoolJobVisibility(where: WhereExpressionBuilder, visibility: SpoolJobVisibility): void {
  where.where('1 = 0');

  if (visibility.kinds.length > 0) {
    where.orWhere('job.kind IN (:...visibleKinds)', { visibleKinds: visibility.kinds });
  }

  if (visibility.sendDocumentTypes.length === 0) return;

  where.orWhere(
    new Brackets((send) => {
      send.where('job.kind = :sendKind', { sendKind: SpoolJobKind.DOCUMENT_SEND }).andWhere(
        new Brackets((types) => {
          types.where('1 = 0');

          const named = visibility.sendDocumentTypes.filter((type) => type !== 'invoice');

          if (named.length > 0) {
            types.orWhere('job.document_type IN (:...visibleSendTypes)', { visibleSendTypes: named });
          }

          if (visibility.sendDocumentTypes.includes('invoice')) {
            types.orWhere('(job.document_type IS NULL OR job.document_type NOT IN (:...nonInvoiceSendTypes))', {
              nonInvoiceSendTypes: [...SPOOL_SEND_NON_INVOICE_DOCUMENT_TYPES],
            });
          }
        }),
      );

      if (!visibility.letters) {
        send.andWhere("COALESCE(job.payload ->> 'channel', '') <> 'letter'");
      }
    }),
  );
}
