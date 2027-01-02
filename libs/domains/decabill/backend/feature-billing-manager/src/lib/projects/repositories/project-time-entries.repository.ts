import { applyProjectTenantFilter } from '@forepath/decabill/backend/util-tenant-query';
import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';

import { ProjectTimeEntryEntity } from '../entities/project-time-entry.entity';

@Injectable()
export class ProjectTimeEntriesRepository {
  constructor(
    @InjectRepository(ProjectTimeEntryEntity)
    private readonly repository: Repository<ProjectTimeEntryEntity>,
  ) {}

  private baseQuery(alias = 'entry') {
    return this.repository
      .createQueryBuilder(alias)
      .innerJoin('billing_projects', 'project', `project.id = ${alias}.project_id`);
  }

  async findByIdOrThrow(id: string): Promise<ProjectTimeEntryEntity> {
    const qb = this.baseQuery('entry').where('entry.id = :id', { id });

    applyProjectTenantFilter(qb, 'project');

    const entity = await qb.getOne();

    if (!entity) {
      throw new NotFoundException(`Project time entry with ID ${id} not found`);
    }

    return entity;
  }

  async findAllByProject(
    projectId: string,
    limit: number,
    offset: number,
    ticketId?: string | null,
    search?: string | null,
  ): Promise<{ items: ProjectTimeEntryEntity[]; total: number }> {
    const qb = this.baseQuery('entry')
      .where('entry.project_id = :projectId', { projectId })
      .orderBy('entry.startedAt', 'DESC');

    if (ticketId) {
      qb.andWhere('entry.ticket_id = :ticketId', { ticketId });
    }

    const term = search?.trim();

    if (term) {
      // Search strip of the time-entries table (DB-12): entry description or ticket title, case-insensitive.
      const pattern = `%${term.replace(/[\\%_]/g, (char) => `\\${char}`)}%`;

      qb.leftJoin('entry.ticket', 'searchTicket').andWhere(
        '(entry.description ILIKE :search OR searchTicket.title ILIKE :search)',
        { search: pattern },
      );
    }

    applyProjectTenantFilter(qb, 'project');

    const total = await qb.getCount();
    const items = await qb.take(limit).skip(offset).getMany();

    return { items, total };
  }

  async findUnbilledByProject(projectId: string): Promise<ProjectTimeEntryEntity[]> {
    const qb = this.baseQuery('entry')
      .where('entry.project_id = :projectId', { projectId })
      .andWhere('entry.billed_at IS NULL')
      .orderBy('entry.startedAt', 'ASC');

    applyProjectTenantFilter(qb, 'project');

    return await qb.getMany();
  }

  async findUnbilledTimeBounds(projectId: string): Promise<{
    from: Date | null;
    to: Date | null;
    entryCount: number;
  }> {
    const qb = this.baseQuery('entry')
      .select('MIN(entry.started_at)', 'minStarted')
      .addSelect('MAX(entry.ended_at)', 'maxEnded')
      .addSelect('COUNT(entry.id)', 'entryCount')
      .where('entry.project_id = :projectId', { projectId })
      .andWhere('entry.billed_at IS NULL');

    applyProjectTenantFilter(qb, 'project');

    const row = await qb.getRawOne<{ minStarted: string | null; maxEnded: string | null; entryCount: string }>();

    return {
      from: row?.minStarted ? new Date(row.minStarted) : null,
      to: row?.maxEnded ? new Date(row.maxEnded) : null,
      entryCount: parseInt(row?.entryCount ?? '0', 10),
    };
  }

  async findByProjectInRange(
    projectId: string,
    from: Date,
    to: Date,
    options?: { unbilledOnly?: boolean },
  ): Promise<ProjectTimeEntryEntity[]> {
    const qb = this.baseQuery('entry')
      .where('entry.project_id = :projectId', { projectId })
      .andWhere('entry.started_at >= :from', { from })
      .andWhere('entry.ended_at <= :to', { to })
      .orderBy('entry.startedAt', 'ASC');

    if (options?.unbilledOnly) {
      qb.andWhere('entry.billed_at IS NULL');
    }

    applyProjectTenantFilter(qb, 'project');

    return await qb.getMany();
  }

  async findByInvoiceId(invoiceId: string): Promise<ProjectTimeEntryEntity[]> {
    const qb = this.baseQuery('entry')
      .where('entry.invoice_id = :invoiceId', { invoiceId })
      .orderBy('entry.startedAt', 'ASC');

    applyProjectTenantFilter(qb, 'project');

    return await qb.getMany();
  }

  async findUnbilledByProjectInRange(projectId: string, from: Date, to: Date): Promise<ProjectTimeEntryEntity[]> {
    const qb = this.baseQuery('entry')
      .where('entry.project_id = :projectId', { projectId })
      .andWhere('entry.billed_at IS NULL')
      .andWhere('entry.started_at >= :from', { from })
      .andWhere('entry.ended_at <= :to', { to })
      .orderBy('entry.startedAt', 'ASC');

    applyProjectTenantFilter(qb, 'project');

    return await qb.getMany();
  }

  async findUnbilledByProjectInRangeForUpdate(
    projectId: string,
    from: Date,
    to: Date,
    manager: EntityManager,
  ): Promise<ProjectTimeEntryEntity[]> {
    const qb = manager
      .getRepository(ProjectTimeEntryEntity)
      .createQueryBuilder('entry')
      .innerJoin('billing_projects', 'project', 'project.id = entry.project_id')
      .where('entry.project_id = :projectId', { projectId })
      .andWhere('entry.billed_at IS NULL')
      .andWhere('entry.started_at >= :from', { from })
      .andWhere('entry.ended_at <= :to', { to })
      .orderBy('entry.startedAt', 'ASC')
      .setLock('pessimistic_write');

    applyProjectTenantFilter(qb, 'project');

    return await qb.getMany();
  }

  async sumDurationMinutes(projectId: string, billed?: boolean): Promise<number> {
    const qb = this.baseQuery('entry')
      .select('COALESCE(SUM(entry.duration_minutes), 0)', 'total')
      .where('entry.project_id = :projectId', { projectId });

    applyProjectTenantFilter(qb, 'project');

    if (billed === true) {
      qb.andWhere('entry.billed_at IS NOT NULL');
    } else if (billed === false) {
      qb.andWhere('entry.billed_at IS NULL');
    }

    const row = await qb.getRawOne<{ total: string }>();

    return parseInt(row?.total ?? '0', 10);
  }

  /** Tenant-scoped sum of unbilled project time across all projects. */
  async sumUnbilledDurationMinutes(): Promise<number> {
    const qb = this.baseQuery('entry')
      .select('COALESCE(SUM(entry.duration_minutes), 0)', 'total')
      .where('entry.billed_at IS NULL');

    applyProjectTenantFilter(qb, 'project');

    const row = await qb.getRawOne<{ total: string }>();

    return parseInt(row?.total ?? '0', 10);
  }

  /** Tenant-scoped sum of billed project time across all projects. */
  async sumBilledDurationMinutes(): Promise<number> {
    const qb = this.baseQuery('entry')
      .select('COALESCE(SUM(entry.duration_minutes), 0)', 'total')
      .where('entry.billed_at IS NOT NULL');

    applyProjectTenantFilter(qb, 'project');

    const row = await qb.getRawOne<{ total: string }>();

    return parseInt(row?.total ?? '0', 10);
  }

  async create(dto: Partial<ProjectTimeEntryEntity>): Promise<ProjectTimeEntryEntity> {
    const entity = this.repository.create(dto);

    return await this.repository.save(entity);
  }

  async update(id: string, dto: Partial<ProjectTimeEntryEntity>): Promise<ProjectTimeEntryEntity> {
    const entity = await this.findByIdOrThrow(id);

    Object.assign(entity, dto);

    return await this.repository.save(entity);
  }

  async delete(id: string): Promise<void> {
    const entity = await this.findByIdOrThrow(id);

    if (entity.billedAt) {
      throw new NotFoundException(`Project time entry with ID ${id} not found`);
    }

    await this.repository.delete(id);
  }

  async markBilled(
    projectId: string,
    ids: string[],
    invoiceId: string | null,
    billedAt: Date,
    manager?: EntityManager,
  ): Promise<number> {
    if (ids.length === 0) {
      return 0;
    }

    const repository = manager ? manager.getRepository(ProjectTimeEntryEntity) : this.repository;
    const result = await repository
      .createQueryBuilder()
      .update(ProjectTimeEntryEntity)
      .set({ invoiceId, billedAt })
      .where('id IN (:...ids)', { ids })
      .andWhere('project_id = :projectId', { projectId })
      .andWhere('billed_at IS NULL')
      .execute();

    return result.affected ?? 0;
  }
}
