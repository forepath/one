import { applyProjectTenantFilter, getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { Injectable, NotFoundException, Optional } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';

import { hydrateEntitiesBySearchIds } from '../../search/billing-search-hydrate.util';
import { applyBillingSearchIlike } from '../../search/billing-search-ilike.util';
import { BillingSearchIndexService } from '../../search/billing-search-index.service';
import { ProjectEntity } from '../entities/project.entity';
import { ProjectStatus } from '../entities/project.enums';

export interface ProjectTravelTotals {
  totalKm: number;
  totalMinutes: number;
  unbilledKm: number;
  unbilledMinutes: number;
  unbilledTrips: number;
  billedTrips: number;
  billedAmountNet: number;
}

/** A business trip as billed / reported on a project (no driver, no track). */
export interface ProjectTravelTripRow {
  id: string;
  startedAt: Date;
  endedAt: Date;
  distanceKm: number;
  durationMinutes: number;
  startAddress: string | null;
  endAddress: string | null;
  purpose: string | null;
  businessPartner: string | null;
  licensePlate: string | null;
  billedAt: Date | null;
}

function mapTravelRow(row: Record<string, unknown>): ProjectTravelTripRow {
  const startedAt = new Date(row['started_at'] as Date);
  const endedAt = new Date(row['ended_at'] as Date);

  return {
    id: row['id'] as string,
    startedAt,
    endedAt,
    distanceKm: Number(row['end_odometer_km']) - Number(row['start_odometer_km']),
    durationMinutes: Math.max(0, Math.round((endedAt.getTime() - startedAt.getTime()) / 60_000)),
    startAddress: (row['start_address'] as string) ?? null,
    endAddress: (row['end_address'] as string) ?? null,
    purpose: (row['purpose'] as string) ?? null,
    businessPartner: (row['business_partner'] as string) ?? null,
    licensePlate: (row['license_plate'] as string) ?? null,
    billedAt: (row['billed_at'] as Date) ?? null,
  };
}

@Injectable()
export class ProjectsRepository {
  constructor(
    @InjectRepository(ProjectEntity)
    private readonly repository: Repository<ProjectEntity>,
    @Optional() private readonly billingSearchIndexService?: BillingSearchIndexService,
  ) {}

  async findByIdOrThrow(id: string): Promise<ProjectEntity> {
    const qb = this.repository.createQueryBuilder('project').where('project.id = :id', { id });

    applyProjectTenantFilter(qb, 'project');

    const entity = await qb.getOne();

    if (!entity) {
      throw new NotFoundException(`Project with ID ${id} not found`);
    }

    return entity;
  }

  async findByIdForUser(userId: string, id: string): Promise<ProjectEntity | null> {
    return await this.repository
      .createQueryBuilder('project')
      .innerJoin('users', 'user', 'user.id = project.user_id')
      .where('project.id = :id', { id })
      .andWhere('project.user_id = :userId', { userId })
      .andWhere('user.tenant_id = :tenantId', { tenantId: getRequiredTenantId() })
      .getOne();
  }

  async findAllByUser(
    userId: string,
    limit: number,
    offset: number,
    search?: string,
  ): Promise<{ items: ProjectEntity[]; total: number }> {
    if (search?.trim() && this.billingSearchIndexService) {
      const lookup = await this.billingSearchIndexService.searchIds('projects', search.trim(), {
        tenantId: getRequiredTenantId(),
        limit,
        offset,
        extraFilters: { userId },
      });
      const hydrated = await hydrateEntitiesBySearchIds(this.repository, lookup);

      if (hydrated) {
        return hydrated;
      }
    }

    const qb = this.repository
      .createQueryBuilder('project')
      .innerJoin('users', 'user', 'user.id = project.user_id')
      .where('project.user_id = :userId', { userId })
      .andWhere('user.tenant_id = :tenantId', { tenantId: getRequiredTenantId() })
      .orderBy('project.updatedAt', 'DESC');

    if (search?.trim()) {
      applyBillingSearchIlike(qb, 'projects', 'project', search);
    }

    const total = await qb.getCount();
    const items = await qb.take(limit).skip(offset).getMany();

    return { items, total };
  }

  async findAll(
    limit: number,
    offset: number,
    options?: { search?: string; userId?: string },
  ): Promise<{ items: ProjectEntity[]; total: number }> {
    if (options?.search?.trim() && this.billingSearchIndexService) {
      const lookup = await this.billingSearchIndexService.searchIds('projects', options.search.trim(), {
        tenantId: getRequiredTenantId(),
        limit,
        offset,
        extraFilters: options.userId ? { userId: options.userId } : undefined,
      });
      const hydrated = await hydrateEntitiesBySearchIds(this.repository, lookup);

      if (hydrated) {
        return hydrated;
      }
    }

    const qb = this.repository.createQueryBuilder('project').orderBy('project.updatedAt', 'DESC');

    applyProjectTenantFilter(qb, 'project');

    if (options?.userId) {
      qb.andWhere('project.user_id = :filterUserId', { filterUserId: options.userId });
    }

    if (options?.search?.trim()) {
      applyBillingSearchIlike(qb, 'projects', 'project', options.search);
    }

    const total = await qb.getCount();
    const items = await qb.take(limit).skip(offset).getMany();

    return { items, total };
  }

  async countBilledTimeEntries(projectId: string): Promise<number> {
    const result = await this.repository.manager
      .createQueryBuilder()
      .select('COUNT(*)', 'count')
      .from('billing_project_time_entries', 'te')
      .where('te.project_id = :projectId', { projectId })
      .andWhere('te.billed_at IS NOT NULL')
      .getRawOne<{ count: string }>();

    return parseInt(result?.count ?? '0', 10);
  }

  /** Issued (non-draft) invoices of the project, voided ones included (they were billed in its currency). */
  async countIssuedInvoices(projectId: string): Promise<number> {
    const result = await this.repository.manager
      .createQueryBuilder()
      .select('COUNT(*)', 'count')
      .from('billing_invoices', 'inv')
      .where('inv.project_id = :projectId', { projectId })
      .andWhere('inv.status <> :draft', { draft: 'draft' })
      .getRawOne<{ count: string }>();

    return parseInt(result?.count ?? '0', 10);
  }

  async countUnbilledTimeEntries(projectId: string): Promise<number> {
    const result = await this.repository.manager
      .createQueryBuilder()
      .select('COUNT(*)', 'count')
      .from('billing_project_time_entries', 'te')
      .where('te.project_id = :projectId', { projectId })
      .andWhere('te.billed_at IS NULL')
      .getRawOne<{ count: string }>();

    return parseInt(result?.count ?? '0', 10);
  }

  async countByStatus(status: ProjectStatus): Promise<number> {
    const qb = this.repository.createQueryBuilder('project').where('project.status = :status', { status });

    applyProjectTenantFilter(qb, 'project');

    return await qb.getCount();
  }

  async create(dto: Partial<ProjectEntity>): Promise<ProjectEntity> {
    const entity = this.repository.create(dto);

    return await this.repository.save(entity);
  }

  async update(id: string, dto: Partial<ProjectEntity>): Promise<ProjectEntity> {
    const entity = await this.findByIdOrThrow(id);

    // Only the given fields: an `undefined` value means "unchanged" and must not blank the returned entity (the
    // response and the `project.updated` webhook are built from it).
    for (const [key, value] of Object.entries(dto)) {
      if (value !== undefined) {
        (entity as unknown as Record<string, unknown>)[key] = value;
      }
    }

    return await this.repository.save(entity);
  }

  /** Business trips of the project (vehicle logbook): distance / driving time, all and unbilled. */
  async travelTotals(projectId: string): Promise<ProjectTravelTotals> {
    const [row] = await this.repository.manager.query(
      `SELECT COALESCE(SUM(end_odometer_km - start_odometer_km), 0)::int AS total_km,
              COALESCE(SUM(EXTRACT(EPOCH FROM (ended_at - started_at)) / 60), 0)::int AS total_minutes,
              COALESCE(SUM(end_odometer_km - start_odometer_km) FILTER (WHERE billed_at IS NULL AND billable), 0)::int AS unbilled_km,
              COALESCE(SUM(EXTRACT(EPOCH FROM (ended_at - started_at)) / 60) FILTER (WHERE billed_at IS NULL AND billable), 0)::int AS unbilled_minutes,
              COUNT(*) FILTER (WHERE billed_at IS NULL AND billable)::int AS unbilled_trips,
              COUNT(*) FILTER (WHERE billed_at IS NOT NULL)::int AS billed_trips,
              COALESCE(SUM(billed_amount_net), 0) AS billed_amount
         FROM billing_vehicle_trips
        WHERE project_id = $1 AND trip_type = 'business' AND status = 'complete'`,
      [projectId],
    );

    return {
      totalKm: row?.total_km ?? 0,
      totalMinutes: row?.total_minutes ?? 0,
      unbilledKm: row?.unbilled_km ?? 0,
      unbilledMinutes: row?.unbilled_minutes ?? 0,
      unbilledTrips: row?.unbilled_trips ?? 0,
      billedTrips: row?.billed_trips ?? 0,
      billedAmountNet: Number(row?.billed_amount ?? 0),
    };
  }

  /** Unbilled billable business trips of the project (default range of the bill effort modal). */
  async unbilledTravelBounds(projectId: string): Promise<{ from: Date | null; to: Date | null; count: number }> {
    const [row] = await this.repository.manager.query(
      `SELECT MIN(started_at) AS from, MAX(ended_at) AS to, COUNT(*)::int AS count FROM billing_vehicle_trips
        WHERE project_id = $1 AND trip_type = 'business' AND status = 'complete' AND billable AND billed_at IS NULL`,
      [projectId],
    );

    return { from: row?.from ?? null, to: row?.to ?? null, count: row?.count ?? 0 };
  }

  /** Unbilled billable trips fully inside [from, to], locked (`FOR UPDATE`) in the given transaction. */
  async findUnbilledTripsInRangeForUpdate(
    projectId: string,
    from: Date,
    to: Date,
    manager: EntityManager,
  ): Promise<ProjectTravelTripRow[]> {
    const rows: Array<Record<string, unknown>> = await manager.query(
      `SELECT t.id, t.started_at, t.ended_at, t.start_odometer_km, t.end_odometer_km, t.start_address, t.end_address,
              t.purpose, t.business_partner, t.billed_at, v.license_plate
         FROM billing_vehicle_trips t JOIN billing_vehicles v ON v.id = t.vehicle_id
        WHERE t.project_id = $1 AND t.trip_type = 'business' AND t.status = 'complete' AND t.billable
          AND t.billed_at IS NULL AND t.started_at >= $2 AND t.ended_at <= $3
        ORDER BY t.started_at
        FOR UPDATE OF t`,
      [projectId, from, to],
    );

    return rows.map(mapTravelRow);
  }

  /** Business trips of the project in a range (live effort report). */
  async findTripsInRange(
    projectId: string,
    from: Date,
    to: Date,
    unbilledOnly: boolean,
  ): Promise<ProjectTravelTripRow[]> {
    const rows: Array<Record<string, unknown>> = await this.repository.manager.query(
      `SELECT t.id, t.started_at, t.ended_at, t.start_odometer_km, t.end_odometer_km, t.start_address, t.end_address,
              t.purpose, t.business_partner, t.billed_at, v.license_plate
         FROM billing_vehicle_trips t JOIN billing_vehicles v ON v.id = t.vehicle_id
        WHERE t.project_id = $1 AND t.trip_type = 'business' AND t.status = 'complete'
          AND t.started_at >= $2 AND t.ended_at <= $3 ${unbilledOnly ? 'AND t.billed_at IS NULL AND t.billable' : ''}
        ORDER BY t.started_at`,
      [projectId, from, to],
    );

    return rows.map(mapTravelRow);
  }

  async findTripsByInvoiceId(invoiceId: string): Promise<ProjectTravelTripRow[]> {
    const rows: Array<Record<string, unknown>> = await this.repository.manager.query(
      `SELECT t.id, t.started_at, t.ended_at, t.start_odometer_km, t.end_odometer_km, t.start_address, t.end_address,
              t.purpose, t.business_partner, t.billed_at, v.license_plate
         FROM billing_vehicle_trips t JOIN billing_vehicles v ON v.id = t.vehicle_id
        WHERE t.invoice_id = $1 ORDER BY t.started_at`,
      [invoiceId],
    );

    return rows.map(mapTravelRow);
  }

  /**
   * Marks trips billed with the applied travel prices and their amount (only still unbilled ones; returns the number
   * marked so concurrent billing is detected).
   */
  async markTripsBilled(
    projectId: string,
    trips: Array<{ id: string; amountNet: number }>,
    invoiceId: string | null,
    billedAt: Date,
    kmRateNet: number | null,
    hourRateNet: number | null,
  ): Promise<number> {
    let marked = 0;

    for (const trip of trips) {
      const result = await this.repository.manager.query(
        `UPDATE billing_vehicle_trips
            SET invoice_id = $3, billed_at = $4, billed_km_rate_net = $5, billed_hour_rate_net = $6,
                billed_amount_net = $7, updated_at = now()
          WHERE id = $1 AND project_id = $2 AND billed_at IS NULL`,
        [trip.id, projectId, invoiceId, billedAt, kmRateNet, hourRateNet, trip.amountNet.toFixed(2)],
      );

      marked += Array.isArray(result) && typeof result[1] === 'number' ? result[1] : 0;
    }

    return marked;
  }

  async countBilledTrips(projectId: string): Promise<number> {
    const [row] = await this.repository.manager.query(
      `SELECT COUNT(*)::int AS count FROM billing_vehicle_trips WHERE project_id = $1 AND billed_at IS NOT NULL`,
      [projectId],
    );

    return row?.count ?? 0;
  }

  /** Unbilled billable trips (block deleting the project, like unbilled time). */
  async countUnbilledTrips(projectId: string): Promise<number> {
    const [row] = await this.repository.manager.query(
      `SELECT COUNT(*)::int AS count FROM billing_vehicle_trips
        WHERE project_id = $1 AND trip_type = 'business' AND status <> 'voided' AND billable AND billed_at IS NULL`,
      [projectId],
    );

    return row?.count ?? 0;
  }

  /** Atomically adds `amountNet` to the project's billed time amount (call inside the bill-time lock). */
  async incrementBilledAmountNet(id: string, amountNet: number): Promise<void> {
    await this.repository.manager.query(
      `UPDATE "billing_projects" SET "billed_amount_net" = "billed_amount_net" + $1 WHERE "id" = $2`,
      [amountNet.toFixed(4), id],
    );
  }

  /**
   * Freezes the currency the project is billed in (first bill; call inside the bill-time lock). Never overwrites an
   * existing freeze: returns false when the project was frozen already.
   */
  async freezeBillingCurrency(id: string, currency: string, fxRate: number, fxRateDate: string): Promise<boolean> {
    const result = await this.repository.manager.query(
      `UPDATE "billing_projects"
          SET "billing_currency" = $1, "billing_fx_rate" = $2, "billing_fx_rate_date" = $3
        WHERE "id" = $4 AND "billing_currency" IS NULL`,
      [currency, fxRate.toFixed(8), fxRateDate, id],
    );

    return Array.isArray(result) && typeof result[1] === 'number' ? result[1] > 0 : true;
  }

  async delete(id: string): Promise<void> {
    await this.findByIdOrThrow(id);
    await this.repository.delete(id);
  }

  async countByUserId(userId: string): Promise<number> {
    const qb = this.repository
      .createQueryBuilder('project')
      .innerJoin('users', 'user', 'user.id = project.user_id')
      .where('project.user_id = :userId', { userId })
      .andWhere('user.tenant_id = :tenantId', { tenantId: getRequiredTenantId() });

    return await qb.getCount();
  }

  async countByUserIdAndStatus(userId: string, status: ProjectStatus): Promise<number> {
    const qb = this.repository
      .createQueryBuilder('project')
      .innerJoin('users', 'user', 'user.id = project.user_id')
      .where('project.user_id = :userId', { userId })
      .andWhere('project.status = :status', { status })
      .andWhere('user.tenant_id = :tenantId', { tenantId: getRequiredTenantId() });

    return await qb.getCount();
  }
}
