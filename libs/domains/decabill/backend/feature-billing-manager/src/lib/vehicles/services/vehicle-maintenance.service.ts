import { normalizeCurrency } from '@forepath/shared/shared/util-currency';
import { BadRequestException, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { DataSource } from 'typeorm';

import { toVehicleLicenceCheckWebhookPayload } from '../../notifications/vehicles/vehicles-event-payloads';
import { toVehicleMaintenanceItemWebhookPayload } from '../../notifications/vehicles/vehicles-event-payloads';
import { toVehicleMaintenanceRecordWebhookPayload } from '../../notifications/vehicles/vehicles-event-payloads';
import { VehiclesEventsService } from '../../notifications/vehicles/vehicles-events.service';
import {
  VEHICLE_LICENCE_CHECK_INTERVAL_MONTHS_DEFAULT,
  VEHICLE_LICENCE_CHECK_INTERVAL_MONTHS_SETTING,
  VehicleLicenceCheckMethod,
  VehicleLicenceCheckResult,
} from '../constants/vehicle.constants';
import type {
  CreateVehicleLicenceCheckDto,
  CreateVehicleMaintenanceItemDto,
  CreateVehicleMaintenanceRecordDto,
  PaginatedVehicleResponseDto,
  UpdateVehicleMaintenanceItemDto,
  VehicleDriverResponseDto,
  VehicleLicenceCheckResponseDto,
  VehicleMaintenanceItemResponseDto,
  VehicleMaintenanceRecordResponseDto,
} from '../dto/vehicle.dto';
import { VehicleLicenceCheckEntity } from '../entities/vehicle-licence-check.entity';
import { VehicleMaintenanceItemEntity } from '../entities/vehicle-maintenance-item.entity';
import { VehicleMaintenanceRecordEntity } from '../entities/vehicle-maintenance-record.entity';
import {
  addMonthsToDate,
  driverKey,
  intSetting,
  likeTerm,
  publishVehicleEvent,
  tenantCondition,
  todayIso,
  toNumberOrNull,
  type VehicleViewScope,
} from '../utils/vehicle-scope.util';

import { VehiclesService } from './vehicles.service';

/** Days before the next licence check is shown as due. */
const LICENCE_CHECK_LEAD_DAYS = 14;
/** Item `m` of vehicle `v` within its lead time (by date or odometer), not yet overdue. */
const MAINTENANCE_DUE_SQL = `((m.next_due_on IS NOT NULL AND m.next_due_on >= CURRENT_DATE AND m.next_due_on <= CURRENT_DATE + m.lead_days)
  OR (m.next_due_km IS NOT NULL AND m.next_due_km > v.odometer_km AND m.next_due_km - v.odometer_km <= m.lead_km))`;
/** Item `m` of vehicle `v` past its due date or odometer reading. */
const MAINTENANCE_OVERDUE_SQL = `((m.next_due_on IS NOT NULL AND m.next_due_on < CURRENT_DATE)
  OR (m.next_due_km IS NOT NULL AND m.next_due_km <= v.odometer_km))`;

/** Default and maximum page size of the fleet lists (same bounds as the request DTO). */
function page(filter: { limit?: number; offset?: number }): { limit: number; offset: number } {
  return {
    limit: Math.min(Math.max(filter.limit ?? 50, 1), 500),
    offset: Math.max(filter.offset ?? 0, 0),
  };
}

/** Total of a window-counted (`COUNT(*) OVER () AS total_count`) page; 0 for an empty page. */
function totalOf(rows: Array<{ total_count?: unknown }>): number {
  return Number(rows[0]?.total_count ?? 0);
}

/**
 * Maintenance and inspections (due by date and / or odometer, performed work) and driver licence checks.
 */
@Injectable()
export class VehicleMaintenanceService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly vehicles: VehiclesService,
    @Optional() private readonly publisher?: VehiclesEventsService,
  ) {}

  /** Name of the account's employee profile (staff drivers), or null. */
  private async employeeName(tenantId: string, userId: string): Promise<string | null> {
    const rows: Array<{ name: string | null }> = await this.dataSource.query(
      `SELECT NULLIF(TRIM(CONCAT_WS(' ', first_name, last_name)), '') AS name
         FROM billing_employee_profiles
        WHERE tenant_id = $1 AND user_id = $2
        LIMIT 1`,
      [tenantId, userId],
    );

    return rows[0]?.name ?? null;
  }

  // ── Maintenance items ──────────────────────────────────────────────────────

  /** Maintenance items, due / overdue first (paged; `dueOnly` = within lead time or overdue). */
  async listItems(
    scope: VehicleViewScope,
    filter: { vehicleId?: string; dueOnly?: boolean; search?: string; limit?: number; offset?: number },
  ): Promise<PaginatedVehicleResponseDto<VehicleMaintenanceItemResponseDto>> {
    const { limit, offset } = page(filter);
    const params: unknown[] = [];
    const conditions = [tenantCondition(scope, 'm', params), `v.status <> 'disposed'`];

    if (filter.vehicleId) {
      params.push(filter.vehicleId);
      conditions.push(`m.vehicle_id = $${params.length}`);
    }

    if (filter.dueOnly) {
      conditions.push(`m.active AND (${MAINTENANCE_DUE_SQL} OR ${MAINTENANCE_OVERDUE_SQL})`);
    }

    if (filter.search?.trim()) {
      params.push(likeTerm(filter.search));
      conditions.push(
        `(m.title ILIKE $${params.length} OR v.license_plate ILIKE $${params.length} OR v.vehicle_number ILIKE $${params.length})`,
      );
    }

    params.push(limit, offset);

    const rows: Array<Record<string, unknown>> = await this.dataSource.query(
      `SELECT m.*, v.license_plate, v.odometer_km AS vehicle_odometer_km, COUNT(*) OVER () AS total_count
         FROM billing_vehicle_maintenance_items m JOIN billing_vehicles v ON v.id = m.vehicle_id
        WHERE ${conditions.join(' AND ')}
        ORDER BY m.active DESC,
                 CASE WHEN ${MAINTENANCE_OVERDUE_SQL} THEN 0 WHEN ${MAINTENANCE_DUE_SQL} THEN 1 ELSE 2 END,
                 m.next_due_on ASC NULLS LAST, m.next_due_km ASC NULLS LAST, m.id
        LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params,
    );

    return { items: rows.map((row) => this.mapItemRow(row)), total: totalOf(rows), limit, offset };
  }

  async createItem(tenantId: string, dto: CreateVehicleMaintenanceItemDto): Promise<VehicleMaintenanceItemResponseDto> {
    const vehicle = await this.vehicles.findForTenant(tenantId, dto.vehicleId);

    if (!dto.nextDueOn && dto.nextDueKm == null && !dto.intervalMonths && !dto.intervalKm) {
      throw new BadRequestException('Set a due date, a due odometer reading or an interval');
    }

    const today = todayIso();
    const item = await this.dataSource.getRepository(VehicleMaintenanceItemEntity).save({
      tenantId,
      vehicleId: vehicle.id,
      kind: dto.kind,
      title: dto.title,
      intervalMonths: dto.intervalMonths ?? null,
      intervalKm: dto.intervalKm ?? null,
      nextDueOn: dto.nextDueOn ?? (dto.intervalMonths ? addMonthsToDate(today, dto.intervalMonths) : null),
      nextDueKm: dto.nextDueKm ?? (dto.intervalKm ? vehicle.odometerKm + dto.intervalKm : null),
      leadDays: dto.leadDays ?? 30,
      leadKm: dto.leadKm ?? 1000,
      active: dto.active ?? true,
      notes: dto.notes ?? null,
    });
    const response = await this.getItem(tenantId, item.id);

    publishVehicleEvent(this.publisher, tenantId, 'vehicle.maintenance.created', {
      maintenance: toVehicleMaintenanceItemWebhookPayload(response),
    });

    return response;
  }

  async updateItem(
    tenantId: string,
    id: string,
    dto: UpdateVehicleMaintenanceItemDto,
  ): Promise<VehicleMaintenanceItemResponseDto> {
    const item = await this.findItem(tenantId, id);
    const patch: Partial<VehicleMaintenanceItemEntity> = {};

    for (const key of [
      'kind',
      'title',
      'intervalMonths',
      'intervalKm',
      'nextDueOn',
      'nextDueKm',
      'leadDays',
      'leadKm',
      'active',
      'notes',
    ] as const) {
      if (dto[key] !== undefined) {
        (patch as Record<string, unknown>)[key] = dto[key];
      }
    }

    if (patch.nextDueOn !== undefined || patch.nextDueKm !== undefined) {
      // A new due date re-arms the reminders.
      patch.notifiedDueAt = null;
      patch.notifiedOverdueAt = null;
    }

    await this.dataSource.getRepository(VehicleMaintenanceItemEntity).update({ id: item.id }, patch);

    const response = await this.getItem(tenantId, id);

    publishVehicleEvent(this.publisher, tenantId, 'vehicle.maintenance.updated', {
      maintenance: toVehicleMaintenanceItemWebhookPayload(response),
    });

    return response;
  }

  async deleteItem(tenantId: string, id: string): Promise<void> {
    const item = await this.findItem(tenantId, id);

    await this.dataSource.getRepository(VehicleMaintenanceItemEntity).delete({ id: item.id });
    publishVehicleEvent(this.publisher, tenantId, 'vehicle.maintenance.deleted', {
      maintenance: { id: item.id, vehicleId: item.vehicleId, kind: item.kind },
    });
  }

  /** Records performed maintenance; for an item it advances the next due date / reading by the interval. */
  async recordMaintenance(
    tenantId: string,
    userId: string | null,
    itemId: string | null,
    dto: CreateVehicleMaintenanceRecordDto,
  ): Promise<VehicleMaintenanceRecordResponseDto> {
    const item = itemId ? await this.findItem(tenantId, itemId) : null;
    const vehicleId = item?.vehicleId ?? dto.vehicleId;

    if (!vehicleId) {
      throw new BadRequestException('vehicleId is required');
    }

    const vehicle = await this.vehicles.findForTenant(tenantId, vehicleId);
    const kind = dto.kind ?? item?.kind;
    const title = dto.title ?? item?.title;

    if (!kind || !title) {
      throw new BadRequestException('kind and title are required');
    }

    if (dto.supplierInvoiceId) {
      const rows = await this.dataSource.query(
        `SELECT s.id FROM billing_supplier_invoices s JOIN billing_supplier_profiles p ON p.id = s.supplier_id
          WHERE s.id = $1 AND p.tenant_id = $2`,
        [dto.supplierInvoiceId, tenantId],
      );

      if (rows.length === 0) {
        throw new BadRequestException('Unknown supplier invoice');
      }
    }

    const record = await this.dataSource.transaction(async (manager) => {
      const saved = await manager.getRepository(VehicleMaintenanceRecordEntity).save({
        tenantId,
        vehicleId: vehicle.id,
        itemId: item?.id ?? null,
        kind,
        title,
        performedOn: dto.performedOn,
        odometerKm: dto.odometerKm ?? null,
        workshop: dto.workshop ?? null,
        result: dto.result ?? null,
        costNet: dto.costNet == null ? null : dto.costNet.toFixed(2),
        currency: normalizeCurrency(dto.currency ?? vehicle.currency),
        supplierInvoiceId: dto.supplierInvoiceId ?? null,
        notes: dto.notes ?? null,
        createdByUserId: userId,
      });

      if (item) {
        const odometer = dto.odometerKm ?? vehicle.odometerKm;

        await manager.getRepository(VehicleMaintenanceItemEntity).update(
          { id: item.id },
          {
            lastDoneOn: dto.performedOn,
            lastDoneKm: dto.odometerKm ?? null,
            nextDueOn:
              dto.nextDueOn !== undefined
                ? dto.nextDueOn
                : item.intervalMonths
                  ? addMonthsToDate(dto.performedOn, item.intervalMonths)
                  : null,
            nextDueKm: item.intervalKm ? odometer + item.intervalKm : null,
            notifiedDueAt: null,
            notifiedOverdueAt: null,
          },
        );
      }

      await this.vehicles.recordOdometer(manager, vehicle.id, dto.odometerKm, new Date(`${dto.performedOn}T12:00:00Z`));

      return saved;
    });
    const response = (
      await this.listRecords(
        { tenantFilter: tenantId, requestTenantId: tenantId, global: false },
        { recordId: record.id },
      )
    ).items[0];

    publishVehicleEvent(this.publisher, tenantId, 'vehicle.maintenance.completed', {
      maintenance: toVehicleMaintenanceRecordWebhookPayload(response),
    });

    return response;
  }

  /** Performed maintenance, newest first (paged). */
  async listRecords(
    scope: VehicleViewScope,
    filter: { vehicleId?: string; recordId?: string; search?: string; limit?: number; offset?: number },
  ): Promise<PaginatedVehicleResponseDto<VehicleMaintenanceRecordResponseDto>> {
    const { limit, offset } = page(filter);
    const params: unknown[] = [];
    const conditions = [tenantCondition(scope, 'r', params)];

    if (filter.vehicleId) {
      params.push(filter.vehicleId);
      conditions.push(`r.vehicle_id = $${params.length}`);
    }

    if (filter.recordId) {
      params.push(filter.recordId);
      conditions.push(`r.id = $${params.length}`);
    }

    if (filter.search?.trim()) {
      params.push(likeTerm(filter.search));
      conditions.push(
        `(r.title ILIKE $${params.length} OR r.workshop ILIKE $${params.length} OR v.license_plate ILIKE $${params.length}
          OR s.invoice_number ILIKE $${params.length})`,
      );
    }

    params.push(limit, offset);

    const rows: Array<Record<string, unknown>> = await this.dataSource.query(
      `SELECT r.*, v.license_plate, s.invoice_number AS supplier_invoice_number, COUNT(*) OVER () AS total_count,
              (SELECT COUNT(*) FROM billing_vehicle_attachments a
                WHERE a.owner_type = 'maintenance_record' AND a.owner_id = r.id)::int AS attachment_count
         FROM billing_vehicle_maintenance_records r
         JOIN billing_vehicles v ON v.id = r.vehicle_id
         LEFT JOIN billing_supplier_invoices s ON s.id = r.supplier_invoice_id
        WHERE ${conditions.join(' AND ')}
        ORDER BY r.performed_on DESC, r.created_at DESC, r.id
        LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params,
    );

    return {
      items: rows.map((row) => ({
        id: row['id'] as string,
        tenantId: row['tenant_id'] as string,
        vehicleId: row['vehicle_id'] as string,
        licensePlate: (row['license_plate'] as string) ?? null,
        itemId: (row['item_id'] as string) ?? null,
        kind: row['kind'] as string,
        title: row['title'] as string,
        performedOn: dateString(row['performed_on']) as string,
        odometerKm: (row['odometer_km'] as number) ?? null,
        workshop: (row['workshop'] as string) ?? null,
        result: (row['result'] as string) ?? null,
        costNet: toNumberOrNull(row['cost_net'] as string),
        currency: row['currency'] as string,
        supplierInvoiceId: (row['supplier_invoice_id'] as string) ?? null,
        supplierInvoiceNumber: (row['supplier_invoice_number'] as string) ?? null,
        notes: (row['notes'] as string) ?? null,
        attachmentCount: Number(row['attachment_count'] ?? 0),
        createdAt: row['created_at'] as Date,
      })),
      total: totalOf(rows),
      limit,
      offset,
    };
  }

  async deleteRecord(tenantId: string, id: string): Promise<void> {
    const record = await this.dataSource
      .getRepository(VehicleMaintenanceRecordEntity)
      .findOne({ where: { id, tenantId }, select: { id: true, vehicleId: true, itemId: true } });
    const result = await this.dataSource.getRepository(VehicleMaintenanceRecordEntity).delete({ id, tenantId });

    if (!result.affected) {
      throw new NotFoundException('Maintenance record not found');
    }

    await this.dataSource.query(
      `DELETE FROM billing_vehicle_attachments WHERE owner_type = 'maintenance_record' AND owner_id = $1`,
      [id],
    );
    publishVehicleEvent(this.publisher, tenantId, 'vehicle.maintenance_record.deleted', {
      maintenanceRecord: { id, vehicleId: record?.vehicleId ?? null, itemId: record?.itemId ?? null },
    });
  }

  private async getItem(tenantId: string, id: string): Promise<VehicleMaintenanceItemResponseDto> {
    const rows: Array<Record<string, unknown>> = await this.dataSource.query(
      `SELECT m.*, v.license_plate, v.odometer_km AS vehicle_odometer_km
         FROM billing_vehicle_maintenance_items m JOIN billing_vehicles v ON v.id = m.vehicle_id
        WHERE m.id = $1 AND m.tenant_id = $2`,
      [id, tenantId],
    );

    if (rows.length === 0) {
      throw new NotFoundException('Maintenance item not found');
    }

    return this.mapItemRow(rows[0]);
  }

  private async findItem(tenantId: string, id: string): Promise<VehicleMaintenanceItemEntity> {
    const item = await this.dataSource.getRepository(VehicleMaintenanceItemEntity).findOne({ where: { id, tenantId } });

    if (!item) {
      throw new NotFoundException('Maintenance item not found');
    }

    return item;
  }

  mapItemRow(row: Record<string, unknown>): VehicleMaintenanceItemResponseDto {
    const nextDueOn = dateString(row['next_due_on']);
    const nextDueKm = (row['next_due_km'] as number | null) ?? null;
    const odometer = Number(row['vehicle_odometer_km'] ?? 0);
    const leadDays = Number(row['lead_days'] ?? 30);
    const leadKm = Number(row['lead_km'] ?? 1000);
    const remainingDays = nextDueOn ? daysBetween(todayIso(), nextDueOn) : null;
    const remainingKm = nextDueKm !== null ? nextDueKm - odometer : null;
    const overdue = (remainingDays !== null && remainingDays < 0) || (remainingKm !== null && remainingKm <= 0);
    const due =
      (remainingDays !== null && remainingDays <= leadDays) || (remainingKm !== null && remainingKm <= leadKm);

    return {
      id: row['id'] as string,
      tenantId: row['tenant_id'] as string,
      vehicleId: row['vehicle_id'] as string,
      licensePlate: (row['license_plate'] as string) ?? null,
      kind: row['kind'] as string,
      title: row['title'] as string,
      intervalMonths: (row['interval_months'] as number) ?? null,
      intervalKm: (row['interval_km'] as number) ?? null,
      nextDueOn,
      nextDueKm,
      leadDays,
      leadKm,
      lastDoneOn: dateString(row['last_done_on']),
      lastDoneKm: (row['last_done_km'] as number) ?? null,
      active: Boolean(row['active']),
      dueState: overdue ? 'overdue' : due ? 'due' : 'ok',
      remainingDays,
      remainingKm,
      notes: (row['notes'] as string) ?? null,
    };
  }

  // ── Licence checks ─────────────────────────────────────────────────────────

  async createLicenceCheck(
    tenantId: string,
    userId: string | null,
    dto: CreateVehicleLicenceCheckDto,
  ): Promise<VehicleLicenceCheckResponseDto> {
    let name = dto.driverName?.trim() || null;

    if (dto.driverUserId) {
      const user = await this.vehicles.assertUserInTenant(tenantId, dto.driverUserId);

      name = name ?? (await this.employeeName(tenantId, dto.driverUserId)) ?? user.email;
    }

    if (!name) {
      throw new BadRequestException('Choose a driver (user account or name)');
    }

    if (dto.checkedOn > todayIso()) {
      throw new BadRequestException('The check date cannot be in the future');
    }

    const months = intSetting(
      VEHICLE_LICENCE_CHECK_INTERVAL_MONTHS_SETTING,
      VEHICLE_LICENCE_CHECK_INTERVAL_MONTHS_DEFAULT,
      1,
      60,
    );
    let nextCheckDue = dto.nextCheckDue ?? addMonthsToDate(dto.checkedOn, months);

    // An expiring licence must be checked again when it expires.
    if (dto.licenceExpiresOn && dto.licenceExpiresOn < nextCheckDue) {
      nextCheckDue = dto.licenceExpiresOn;
    }

    const saved = await this.dataSource.getRepository(VehicleLicenceCheckEntity).save({
      tenantId,
      driverUserId: dto.driverUserId ?? null,
      driverName: name,
      driverKey: driverKey(dto.driverUserId, name),
      licenceNumber: dto.licenceNumber ?? null,
      licenceClasses: dto.licenceClasses ?? null,
      issuingCountry: dto.issuingCountry ?? null,
      licenceExpiresOn: dto.licenceExpiresOn ?? null,
      checkedOn: dto.checkedOn,
      method: dto.method ?? VehicleLicenceCheckMethod.VISUAL,
      result: dto.result ?? VehicleLicenceCheckResult.VALID,
      nextCheckDue,
      checkedByUserId: userId,
      notes: dto.notes ?? null,
    });
    const response = this.mapCheck(saved);

    publishVehicleEvent(this.publisher, tenantId, 'vehicle.licence_check.created', {
      licenceCheck: toVehicleLicenceCheckWebhookPayload(response),
    });

    return response;
  }

  /** Licence checks, newest first (paged; `driverKey` = history of one driver). */
  async listLicenceChecks(
    scope: VehicleViewScope,
    filter: { driverKey?: string; driverUserId?: string; search?: string; limit?: number; offset?: number },
  ): Promise<PaginatedVehicleResponseDto<VehicleLicenceCheckResponseDto>> {
    const { limit, offset } = page(filter);
    const qb = this.dataSource.getRepository(VehicleLicenceCheckEntity).createQueryBuilder('c');

    if (scope.tenantFilter !== null) {
      qb.where('c.tenant_id = :tenantId', { tenantId: scope.tenantFilter });
    }

    if (filter.driverKey) {
      qb.andWhere('c.driver_key = :driver', { driver: filter.driverKey });
    }

    if (filter.driverUserId) {
      qb.andWhere('c.driver_user_id = :driverUserId', { driverUserId: filter.driverUserId });
    }

    if (filter.search?.trim()) {
      qb.andWhere('(c.driver_name ILIKE :term OR c.licence_classes ILIKE :term OR c.licence_number ILIKE :term)', {
        term: likeTerm(filter.search),
      });
    }

    const [rows, total] = await qb
      .orderBy('c.checked_on', 'DESC')
      .addOrderBy('c.created_at', 'DESC')
      .skip(offset)
      .take(limit)
      .getManyAndCount();

    return { items: rows.map((row) => this.mapCheck(row)), total, limit, offset };
  }

  async deleteLicenceCheck(tenantId: string, id: string): Promise<void> {
    const check = await this.dataSource
      .getRepository(VehicleLicenceCheckEntity)
      .findOne({ where: { id, tenantId }, select: { id: true, driverUserId: true } });
    const result = await this.dataSource.getRepository(VehicleLicenceCheckEntity).delete({ id, tenantId });

    if (!result.affected) {
      throw new NotFoundException('Licence check not found');
    }

    publishVehicleEvent(this.publisher, tenantId, 'vehicle.licence_check.deleted', {
      licenceCheck: { id, driverUserId: check?.driverUserId ?? null },
    });
  }

  /**
   * Drivers of the fleet: everyone with a licence check, a vehicle assignment or a trip in the last 12 months, with
   * the state of their latest check.
   */
  async listDrivers(
    scope: VehicleViewScope,
    filter: { search?: string; checkState?: string; limit?: number; offset?: number } = {},
  ): Promise<PaginatedVehicleResponseDto<VehicleDriverResponseDto>> {
    const { limit, offset } = page(filter);
    const params: unknown[] = [];
    const c = tenantCondition(scope, 'c', params);
    const t = tenantCondition(scope, 't', params);
    const v = tenantCondition(scope, 'v', params);
    const rows: Array<{
      driver_key: string;
      driver_user_id: string | null;
      driver_name: string | null;
      checked_on: string | null;
      result: string | null;
      next_check_due: string | null;
      licence_expires_on: string | null;
      licence_classes: string | null;
      trip_count: string | null;
      tenant_id: string;
      check_state: VehicleDriverResponseDto['checkState'];
      total_count: string;
    }> = await this.dataSource.query(
      `WITH latest AS (
         SELECT DISTINCT ON (c.tenant_id, c.driver_key) c.tenant_id, c.driver_key, c.driver_user_id, c.driver_name,
                c.checked_on::text AS checked_on, c.result, c.next_check_due::text AS next_check_due,
                c.licence_expires_on::text AS licence_expires_on, c.licence_classes
           FROM billing_vehicle_licence_checks c WHERE ${c}
          ORDER BY c.tenant_id, c.driver_key, c.checked_on DESC, c.created_at DESC
       ),
       trips AS (
         SELECT t.tenant_id,
                CASE WHEN t.driver_user_id IS NOT NULL THEN 'user:' || t.driver_user_id
                     ELSE 'name:' || LOWER(REGEXP_REPLACE(TRIM(t.driver_name), '\\s+', ' ', 'g')) END AS driver_key,
                MAX(t.driver_user_id::text) AS driver_user_id, MAX(t.driver_name) AS driver_name, COUNT(*) AS trip_count
           FROM billing_vehicle_trips t
          WHERE ${t} AND t.status <> 'voided' AND t.started_at >= now() - interval '12 months'
            AND (t.driver_user_id IS NOT NULL OR NULLIF(TRIM(t.driver_name), '') IS NOT NULL)
          GROUP BY 1, 2
       ),
       assigned AS (
         SELECT v.tenant_id,
                CASE WHEN v.default_driver_user_id IS NOT NULL THEN 'user:' || v.default_driver_user_id
                     ELSE 'name:' || LOWER(REGEXP_REPLACE(TRIM(v.default_driver_name), '\\s+', ' ', 'g')) END AS driver_key,
                MAX(v.default_driver_user_id::text) AS driver_user_id, MAX(v.default_driver_name) AS driver_name
           FROM billing_vehicles v
          WHERE ${v} AND v.status <> 'disposed'
            AND (v.default_driver_user_id IS NOT NULL OR NULLIF(TRIM(v.default_driver_name), '') IS NOT NULL)
          GROUP BY 1, 2
       ),
       keys AS (
         SELECT tenant_id, driver_key FROM latest UNION SELECT tenant_id, driver_key FROM trips
         UNION SELECT tenant_id, driver_key FROM assigned
       )
       , drivers AS (
         SELECT k.tenant_id, k.driver_key,
                COALESCE(l.driver_user_id::text, tr.driver_user_id, a.driver_user_id) AS driver_user_id,
                COALESCE(l.driver_name, tr.driver_name, a.driver_name, u.email) AS driver_name,
                l.checked_on, l.result, l.next_check_due, l.licence_expires_on, l.licence_classes, tr.trip_count,
                CASE WHEN l.checked_on IS NULL THEN 'never_checked'
                     WHEN l.result <> 'valid' THEN 'invalid'
                     WHEN l.next_check_due::date < CURRENT_DATE THEN 'overdue'
                     WHEN l.next_check_due::date <= CURRENT_DATE + ${LICENCE_CHECK_LEAD_DAYS} THEN 'due'
                     ELSE 'ok' END AS check_state
           FROM keys k
           LEFT JOIN latest l ON l.tenant_id = k.tenant_id AND l.driver_key = k.driver_key
           LEFT JOIN trips tr ON tr.tenant_id = k.tenant_id AND tr.driver_key = k.driver_key
           LEFT JOIN assigned a ON a.tenant_id = k.tenant_id AND a.driver_key = k.driver_key
           LEFT JOIN users u ON k.driver_key = 'user:' || u.id::text
       )
       SELECT d.*, COUNT(*) OVER () AS total_count FROM drivers d
        WHERE ($${params.length + 1}::text IS NULL OR d.driver_name ILIKE $${params.length + 1} OR d.licence_classes ILIKE $${params.length + 1})
          AND ($${params.length + 2}::text IS NULL
               OR ($${params.length + 2} = 'attention' AND d.check_state <> 'ok')
               OR d.check_state = $${params.length + 2})
        ORDER BY CASE d.check_state WHEN 'invalid' THEN 0 WHEN 'overdue' THEN 1 WHEN 'due' THEN 2
                                    WHEN 'never_checked' THEN 3 ELSE 4 END,
                 d.next_check_due ASC NULLS FIRST, d.driver_name ASC, d.tenant_id, d.driver_key
        LIMIT $${params.length + 3} OFFSET $${params.length + 4}`,
      [...params, filter.search?.trim() ? likeTerm(filter.search) : null, filter.checkState ?? null, limit, offset],
    );

    return {
      items: rows.map((row) => ({
        tenantId: row.tenant_id,
        driverKey: row.driver_key,
        driverUserId: row.driver_user_id,
        driverName: row.driver_name ?? row.driver_key,
        lastCheckedOn: row.checked_on,
        lastResult: row.result,
        nextCheckDue: row.next_check_due,
        licenceExpiresOn: row.licence_expires_on,
        licenceClasses: row.licence_classes,
        checkState: row.check_state,
        tripCount: Number(row.trip_count ?? 0),
      })),
      total: totalOf(rows),
      limit,
      offset,
    };
  }

  private mapCheck(row: VehicleLicenceCheckEntity): VehicleLicenceCheckResponseDto {
    return {
      id: row.id,
      tenantId: row.tenantId,
      driverUserId: row.driverUserId,
      driverName: row.driverName,
      driverKey: row.driverKey,
      licenceNumber: row.licenceNumber,
      licenceClasses: row.licenceClasses,
      issuingCountry: row.issuingCountry,
      licenceExpiresOn: dateString(row.licenceExpiresOn),
      checkedOn: dateString(row.checkedOn) as string,
      method: row.method,
      result: row.result,
      nextCheckDue: dateString(row.nextCheckDue) as string,
      checkedByUserId: row.checkedByUserId,
      notes: row.notes,
      createdAt: row.createdAt,
    };
  }
}

/** `date` columns come back as strings from TypeORM, `Date` from raw drivers in some setups. */
export function dateString(value: unknown): string | null {
  if (value === null || value === undefined || value === '') {
    return null;
  }

  if (value instanceof Date) {
    // node-postgres parses `date` columns as local midnight: read the local calendar day.
    const pad = (n: number) => String(n).padStart(2, '0');

    return `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())}`;
  }

  return String(value).slice(0, 10);
}

export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}
