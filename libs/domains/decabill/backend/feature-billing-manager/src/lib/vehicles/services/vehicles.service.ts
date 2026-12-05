import { normalizeCurrency } from '@forepath/shared/shared/util-currency';
import { BadRequestException, ConflictException, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { DataSource, type EntityManager } from 'typeorm';

import { CostCenterAssignmentTarget } from '../../cost-centers/constants/cost-center.constants';
import { InventoryNumberSequencesRepository } from '../../inventory/repositories/inventory-number-sequences.repository';
import { toVehicleWebhookPayload } from '../../notifications/billing-notification.payloads';
import { BillingNotificationPublisher } from '../../notifications/billing-notification.publisher';
import { VehicleStatus } from '../constants/vehicle.constants';
import type {
  CreateVehicleDto,
  PaginatedVehicleResponseDto,
  UpdateVehicleDto,
  VehicleFieldsDto,
  VehicleListQueryDto,
  VehicleResponseDto,
  VehicleSummaryResponseDto,
} from '../dto/vehicle.dto';
import { VehicleEntity } from '../entities/vehicle.entity';
import {
  isValidLicensePlate,
  isValidVin,
  normalizeLicensePlate,
  normalizeVin,
  vinCheckDigitMatches,
} from '../utils/vehicle-identifiers.util';
import {
  likeTerm,
  publishVehicleEvent,
  tenantCondition,
  toNumberOrNull,
  todayIso,
  type VehicleViewScope,
} from '../utils/vehicle-scope.util';

interface VehicleRow {
  id: string;
  fixed_asset_number: string | null;
  warehouse_code: string | null;
  cost_center_id: string | null;
  cost_center_number: string | null;
  due_count: string;
  overdue_count: string;
  open_accidents: string;
  incomplete_trips: string;
}

/** Extra columns of the vehicle list / detail (joined master data and to-do counts). */
const VEHICLE_EXTRAS_SQL = `
  SELECT v.id,
         fa.asset_number AS fixed_asset_number,
         w.code AS warehouse_code,
         cc.id AS cost_center_id,
         cc.number AS cost_center_number,
         (SELECT COUNT(*) FROM billing_vehicle_maintenance_items m
           WHERE m.vehicle_id = v.id AND m.active
             AND ((m.next_due_on IS NOT NULL AND m.next_due_on <= CURRENT_DATE + m.lead_days AND m.next_due_on >= CURRENT_DATE)
               OR (m.next_due_km IS NOT NULL AND m.next_due_km - v.odometer_km <= m.lead_km AND m.next_due_km > v.odometer_km))
         ) AS due_count,
         (SELECT COUNT(*) FROM billing_vehicle_maintenance_items m
           WHERE m.vehicle_id = v.id AND m.active
             AND ((m.next_due_on IS NOT NULL AND m.next_due_on < CURRENT_DATE)
               OR (m.next_due_km IS NOT NULL AND m.next_due_km <= v.odometer_km))
         ) AS overdue_count,
         (SELECT COUNT(*) FROM billing_vehicle_accidents a
           WHERE a.vehicle_id = v.id AND a.status <> 'closed') AS open_accidents,
         (SELECT COUNT(*) FROM billing_vehicle_trips t
           WHERE t.vehicle_id = v.id AND t.status = 'incomplete') AS incomplete_trips
    FROM billing_vehicles v
    LEFT JOIN billing_accounting_fixed_assets fa ON fa.id = v.fixed_asset_id
    LEFT JOIN billing_inventory_warehouses w ON w.id = v.inventory_warehouse_id
    LEFT JOIN billing_cost_center_assignments ca
      ON ca.target_type = 'vehicle' AND ca.target_id = v.id AND ca.tenant_id = v.tenant_id
    LEFT JOIN billing_cost_centers cc ON cc.id = ca.cost_center_id
   WHERE v.id = ANY($1::uuid[])`;

/** Vehicle master data (per tenant). */
@Injectable()
export class VehiclesService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly numberSequences: InventoryNumberSequencesRepository,
    @Optional() private readonly publisher?: BillingNotificationPublisher,
  ) {}

  async list(
    scope: VehicleViewScope,
    query: VehicleListQueryDto,
  ): Promise<PaginatedVehicleResponseDto<VehicleResponseDto>> {
    const limit = query.limit ?? 50;
    const offset = query.offset ?? 0;
    const qb = this.dataSource.getRepository(VehicleEntity).createQueryBuilder('v');

    if (scope.tenantFilter !== null) {
      qb.where('v.tenant_id = :tenantId', { tenantId: scope.tenantFilter });
    }

    if (query.status) {
      qb.andWhere('v.status = :status', { status: query.status });
    }

    if (query.type) {
      qb.andWhere('v.type = :type', { type: query.type });
    }

    if (query.search?.trim()) {
      qb.andWhere(
        `(v.license_plate ILIKE :term OR v.vin ILIKE :term OR v.vehicle_number ILIKE :term OR v.make ILIKE :term
          OR v.model ILIKE :term OR v.default_driver_name ILIKE :term
          OR REPLACE(REPLACE(v.license_plate, ' ', ''), '-', '') ILIKE :plain)`,
        { term: likeTerm(query.search), plain: likeTerm(query.search.replace(/[\s-]/g, '')) },
      );
    }

    const [rows, total] = await qb
      .orderBy("CASE WHEN v.status = 'disposed' THEN 1 ELSE 0 END", 'ASC')
      .addOrderBy('v.licensePlate', 'ASC')
      .skip(offset)
      .take(limit)
      .getManyAndCount();

    return { items: await this.mapMany(rows), total, limit, offset };
  }

  async get(scope: VehicleViewScope, id: string): Promise<VehicleResponseDto> {
    const vehicle = await this.findInScope(scope, id);

    return (await this.mapMany([vehicle]))[0];
  }

  /** Vehicle of a tenant (404 for other tenants). */
  async findForTenant(tenantId: string, id: string, manager?: EntityManager): Promise<VehicleEntity> {
    const vehicle = await (manager ?? this.dataSource.manager)
      .getRepository(VehicleEntity)
      .findOne({ where: { id, tenantId } });

    if (!vehicle) {
      throw new NotFoundException('Vehicle not found');
    }

    return vehicle;
  }

  async findInScope(scope: VehicleViewScope, id: string): Promise<VehicleEntity> {
    const vehicle = await this.dataSource.getRepository(VehicleEntity).findOne({ where: { id } });

    if (!vehicle || (scope.tenantFilter !== null && vehicle.tenantId !== scope.tenantFilter)) {
      throw new NotFoundException('Vehicle not found');
    }

    return vehicle;
  }

  /** Vehicle by id, VIN or licence plate (telematics). */
  async resolveForTenant(
    tenantId: string,
    ref: { vehicleId?: string; vin?: string; licensePlate?: string },
  ): Promise<VehicleEntity> {
    if (ref.vehicleId) {
      return await this.findForTenant(tenantId, ref.vehicleId);
    }

    const vin = normalizeVin(ref.vin);

    if (vin) {
      const byVin = await this.dataSource.getRepository(VehicleEntity).findOne({ where: { tenantId, vin } });

      if (byVin) {
        return byVin;
      }
    }

    if (ref.licensePlate?.trim()) {
      const plainPlate = normalizeLicensePlate(ref.licensePlate).replace(/[\s.-]/g, '');
      const rows: Array<{ id: string }> = await this.dataSource.query(
        `SELECT id FROM billing_vehicles
          WHERE tenant_id = $1 AND REGEXP_REPLACE(UPPER(license_plate), '[\\s.-]', '', 'g') = $2 AND status <> 'disposed'`,
        [tenantId, plainPlate],
      );

      if (rows.length === 1) {
        return await this.findForTenant(tenantId, rows[0].id);
      }

      if (rows.length > 1) {
        throw new BadRequestException('Licence plate is ambiguous; identify the vehicle by id or VIN');
      }
    }

    throw new NotFoundException('Vehicle not found');
  }

  async create(tenantId: string, dto: CreateVehicleDto): Promise<VehicleResponseDto> {
    const plate = this.validPlate(dto.licensePlate);
    const vin = this.validVin(dto.vin);

    await this.validateLinks(tenantId, dto);

    const saved = await this.dataSource.transaction(async (manager) => {
      await this.assertVinFree(manager, tenantId, vin, null);

      const { number, numberScope } = await this.numberSequences.nextPrefixedNumber('VEH', manager);
      const initial = dto.initialOdometerKm ?? 0;
      const entity = manager.getRepository(VehicleEntity).create({
        tenantId,
        vehicleNumber: number,
        numberScope,
        licensePlate: plate,
        vin,
        initialOdometerKm: initial,
        odometerKm: initial,
        odometerReadAt: initial > 0 ? new Date() : null,
        ...this.fields(dto),
      });
      const vehicle = await manager.getRepository(VehicleEntity).save(entity);

      if (dto.costCenterId !== undefined) {
        await this.setCostCenter(manager, tenantId, vehicle.id, dto.costCenterId);
      }

      return vehicle;
    });
    const response = (await this.mapMany([saved]))[0];

    publishVehicleEvent(this.publisher, tenantId, 'vehicle.created', {
      vehicle: toVehicleWebhookPayload(response),
    });

    return response;
  }

  async update(tenantId: string, id: string, dto: UpdateVehicleDto): Promise<VehicleResponseDto> {
    const plate = dto.licensePlate !== undefined ? this.validPlate(dto.licensePlate) : undefined;
    const vin = dto.vin !== undefined ? this.validVin(dto.vin) : undefined;

    await this.validateLinks(tenantId, dto);

    const saved = await this.dataSource.transaction(async (manager) => {
      const vehicle = await manager
        .getRepository(VehicleEntity)
        .createQueryBuilder('v')
        .setLock('pessimistic_write')
        .where('v.id = :id AND v.tenant_id = :tenantId', { id, tenantId })
        .getOne();

      if (!vehicle) {
        throw new NotFoundException('Vehicle not found');
      }

      if (vin !== undefined) {
        await this.assertVinFree(manager, tenantId, vin, id);
        vehicle.vin = vin;
      }

      if (plate !== undefined) {
        vehicle.licensePlate = plate;
      }

      if (dto.initialOdometerKm !== undefined && dto.initialOdometerKm !== vehicle.initialOdometerKm) {
        const [{ count }] = await manager.query(
          `SELECT COUNT(*)::int AS count FROM billing_vehicle_trips WHERE vehicle_id = $1`,
          [id],
        );

        if (count > 0) {
          throw new BadRequestException('The initial odometer reading is locked once the logbook has entries');
        }

        vehicle.initialOdometerKm = dto.initialOdometerKm;
        vehicle.odometerKm = Math.max(vehicle.odometerKm, dto.initialOdometerKm);
      }

      Object.assign(vehicle, this.fields(dto));

      if (vehicle.status === VehicleStatus.DISPOSED && !vehicle.disposedOn) {
        vehicle.disposedOn = todayIso();
      }

      const result = await manager.getRepository(VehicleEntity).save(vehicle);

      if (dto.costCenterId !== undefined) {
        await this.setCostCenter(manager, tenantId, id, dto.costCenterId);
      }

      return result;
    });
    const response = (await this.mapMany([saved]))[0];

    publishVehicleEvent(this.publisher, tenantId, 'vehicle.updated', {
      vehicle: toVehicleWebhookPayload(response),
    });

    return response;
  }

  /** Only vehicles without logbook, fuel entries and accidents can be deleted (dispose / deactivate the others). */
  async delete(tenantId: string, id: string): Promise<void> {
    const vehicle = await this.findForTenant(tenantId, id);
    const [usage] = await this.dataSource.query(
      `SELECT (SELECT COUNT(*) FROM billing_vehicle_trips WHERE vehicle_id = $1)::int AS trips,
              (SELECT COUNT(*) FROM billing_vehicle_fuel_entries WHERE vehicle_id = $1)::int AS fuel,
              (SELECT COUNT(*) FROM billing_vehicle_accidents WHERE vehicle_id = $1)::int AS accidents,
              (SELECT COUNT(*) FROM billing_supplier_invoice_line_items WHERE vehicle_id = $1)::int AS supplier_lines`,
      [id],
    );

    if (usage.trips > 0 || usage.fuel > 0 || usage.accidents > 0 || usage.supplier_lines > 0) {
      throw new ConflictException(
        'The vehicle has logbook entries, fuel entries, accidents or supplier invoice lines; set it to disposed or inactive instead',
      );
    }

    await this.dataSource.transaction(async (manager) => {
      await manager.query(
        `DELETE FROM billing_cost_center_assignments WHERE target_type = 'vehicle' AND target_id = $1`,
        [id],
      );
      await manager.query(`DELETE FROM billing_vehicle_attachments WHERE owner_type = 'vehicle' AND owner_id = $1`, [
        id,
      ]);
      await manager.getRepository(VehicleEntity).delete({ id, tenantId });
    });

    publishVehicleEvent(this.publisher, tenantId, 'vehicle.deleted', {
      vehicle: { id, vehicleNumber: vehicle.vehicleNumber },
    });
  }

  /** Raises the odometer reading (never lowers it). */
  async recordOdometer(
    manager: EntityManager,
    vehicleId: string,
    odometerKm: number | null | undefined,
    readAt: Date = new Date(),
  ): Promise<void> {
    if (odometerKm === null || odometerKm === undefined || !Number.isFinite(odometerKm)) {
      return;
    }

    await manager.query(
      `UPDATE billing_vehicles SET odometer_km = $2, odometer_read_at = $3, updated_at = now()
        WHERE id = $1 AND odometer_km < $2`,
      [vehicleId, Math.floor(odometerKm), readAt],
    );
  }

  async manualOdometer(tenantId: string, id: string, odometerKm: number, readAt?: string): Promise<VehicleResponseDto> {
    const vehicle = await this.findForTenant(tenantId, id);

    if (odometerKm < vehicle.odometerKm) {
      throw new BadRequestException(`The odometer reading cannot be lower than the current ${vehicle.odometerKm} km`);
    }

    await this.recordOdometer(this.dataSource.manager, id, odometerKm, readAt ? new Date(readAt) : new Date());

    const response = await this.get({ tenantFilter: tenantId, requestTenantId: tenantId, global: false }, id);

    publishVehicleEvent(this.publisher, tenantId, 'vehicle.updated', {
      vehicle: toVehicleWebhookPayload(response),
      changed: ['odometer'],
    });

    return response;
  }

  async summary(scope: VehicleViewScope): Promise<VehicleSummaryResponseDto> {
    const params: unknown[] = [];
    const v = tenantCondition(scope, 'v', params);
    const t = tenantCondition(scope, 't', params);
    const a = tenantCondition(scope, 'a', params);
    const [row] = await this.dataSource.query(
      `SELECT
         (SELECT COUNT(*) FROM billing_vehicles v WHERE ${v} AND v.status <> 'disposed')::int AS vehicles,
         (SELECT COUNT(*) FROM billing_vehicles v WHERE ${v} AND v.status = 'active')::int AS active,
         (SELECT COUNT(*) FROM billing_vehicles v WHERE ${v} AND v.status = 'workshop')::int AS in_workshop,
         (SELECT COUNT(*) FROM billing_vehicle_maintenance_items m JOIN billing_vehicles v ON v.id = m.vehicle_id
           WHERE ${v} AND m.active AND v.status <> 'disposed'
             AND ((m.next_due_on IS NOT NULL AND m.next_due_on <= CURRENT_DATE + m.lead_days AND m.next_due_on >= CURRENT_DATE)
               OR (m.next_due_km IS NOT NULL AND m.next_due_km - v.odometer_km <= m.lead_km AND m.next_due_km > v.odometer_km)))::int AS maintenance_due,
         (SELECT COUNT(*) FROM billing_vehicle_maintenance_items m JOIN billing_vehicles v ON v.id = m.vehicle_id
           WHERE ${v} AND m.active AND v.status <> 'disposed'
             AND ((m.next_due_on IS NOT NULL AND m.next_due_on < CURRENT_DATE)
               OR (m.next_due_km IS NOT NULL AND m.next_due_km <= v.odometer_km)))::int AS maintenance_overdue,
         (SELECT COUNT(*) FROM billing_vehicle_accidents a WHERE ${a} AND a.status <> 'closed')::int AS open_accidents,
         (SELECT COUNT(*) FROM billing_vehicle_trips t WHERE ${t} AND t.status = 'incomplete')::int AS incomplete_trips,
         (SELECT COALESCE(SUM(t.end_odometer_km - t.start_odometer_km), 0) FROM billing_vehicle_trips t
           WHERE ${t} AND t.status <> 'voided' AND t.started_at >= date_trunc('month', now()))::int AS km_this_month,
         (SELECT COUNT(*) FROM billing_vehicle_trips t JOIN billing_projects p ON p.id = t.project_id
           WHERE ${t} AND t.status = 'complete' AND t.trip_type = 'business' AND t.billable AND t.billed_at IS NULL
             AND (p.travel_price_per_km_net IS NOT NULL OR p.travel_price_per_hour_net IS NOT NULL))::int AS unbilled_travel`,
      params,
    );
    const drivers = await this.driversCheckDue(scope);

    return {
      vehicles: row.vehicles,
      active: row.active,
      inWorkshop: row.in_workshop,
      maintenanceDue: row.maintenance_due,
      maintenanceOverdue: row.maintenance_overdue,
      openAccidents: row.open_accidents,
      incompleteTrips: row.incomplete_trips,
      driversCheckDue: drivers,
      kmThisMonth: row.km_this_month,
      unbilledTravelTrips: row.unbilled_travel,
    };
  }

  /** Vehicles per status in the scope (one query; OTEL gauges). */
  async countByStatus(scope: VehicleViewScope): Promise<Record<string, number>> {
    const params: unknown[] = [];
    const v = tenantCondition(scope, 'v', params);
    const rows: Array<{ status: string; count: number }> = await this.dataSource.query(
      `SELECT v.status, COUNT(*)::int AS count FROM billing_vehicles v WHERE ${v} GROUP BY v.status`,
      params,
    );

    return Object.fromEntries(rows.map((row) => [row.status, Number(row.count)]));
  }

  /** Drivers (with trips in the last 12 months or a check) whose next licence check is due or overdue. */
  private async driversCheckDue(scope: VehicleViewScope): Promise<number> {
    const params: unknown[] = [];
    const c = tenantCondition(scope, 'c', params);
    const [row] = await this.dataSource.query(
      `SELECT COUNT(*)::int AS count FROM (
         SELECT DISTINCT ON (c.tenant_id, c.driver_key) c.next_check_due, c.result
           FROM billing_vehicle_licence_checks c WHERE ${c}
          ORDER BY c.tenant_id, c.driver_key, c.checked_on DESC, c.created_at DESC
       ) latest WHERE latest.next_check_due <= CURRENT_DATE + 14 OR latest.result <> 'valid'`,
      params,
    );

    return row?.count ?? 0;
  }

  async mapMany(vehicles: VehicleEntity[]): Promise<VehicleResponseDto[]> {
    if (vehicles.length === 0) {
      return [];
    }

    const rows: VehicleRow[] = await this.dataSource.query(VEHICLE_EXTRAS_SQL, [vehicles.map((v) => v.id)]);
    const extras = new Map(rows.map((row) => [row.id, row]));

    return vehicles.map((vehicle) => this.map(vehicle, extras.get(vehicle.id)));
  }

  private map(v: VehicleEntity, extra?: VehicleRow): VehicleResponseDto {
    return {
      id: v.id,
      tenantId: v.tenantId,
      vehicleNumber: v.vehicleNumber,
      licensePlate: v.licensePlate,
      vin: v.vin,
      vinCheckDigitValid: v.vin ? vinCheckDigitMatches(v.vin) : null,
      type: v.type,
      category: v.category,
      make: v.make,
      model: v.model,
      variant: v.variant,
      color: v.color,
      modelYear: v.modelYear,
      firstRegistrationOn: v.firstRegistrationOn,
      fuelType: v.fuelType,
      tankCapacityL: toNumberOrNull(v.tankCapacityL),
      batteryCapacityKwh: toNumberOrNull(v.batteryCapacityKwh),
      seats: v.seats,
      grossWeightKg: v.grossWeightKg,
      co2GKm: v.co2GKm,
      listPriceGross: toNumberOrNull(v.listPriceGross),
      currency: v.currency,
      ownership: v.ownership,
      acquiredOn: v.acquiredOn,
      disposedOn: v.disposedOn,
      status: v.status,
      initialOdometerKm: v.initialOdometerKm,
      odometerKm: v.odometerKm,
      odometerReadAt: v.odometerReadAt,
      defaultDriverUserId: v.defaultDriverUserId,
      defaultDriverName: v.defaultDriverName,
      fixedAssetId: v.fixedAssetId,
      fixedAssetNumber: extra?.fixed_asset_number ?? null,
      inventoryWarehouseId: v.inventoryWarehouseId,
      inventoryWarehouseCode: extra?.warehouse_code ?? null,
      insurer: v.insurer,
      insurancePolicyNumber: v.insurancePolicyNumber,
      expenseAccountNumber: v.expenseAccountNumber,
      costCenterId: extra?.cost_center_id ?? null,
      costCenterNumber: extra?.cost_center_number ?? null,
      notes: v.notes,
      dueMaintenanceCount: Number(extra?.due_count ?? 0),
      overdueMaintenanceCount: Number(extra?.overdue_count ?? 0),
      openAccidentCount: Number(extra?.open_accidents ?? 0),
      incompleteTripCount: Number(extra?.incomplete_trips ?? 0),
      createdAt: v.createdAt,
      updatedAt: v.updatedAt,
    };
  }

  /** Editable fields of a create / update DTO (undefined = keep). */
  private fields(dto: VehicleFieldsDto): Partial<VehicleEntity> {
    const out: Partial<VehicleEntity> = {};
    const assign = <K extends keyof VehicleEntity>(key: K, value: VehicleEntity[K] | undefined) => {
      if (value !== undefined) {
        out[key] = value;
      }
    };
    const decimal = (value: number | null | undefined) =>
      value === undefined ? undefined : value === null ? null : String(value);

    assign('type', dto.type);
    assign('category', dto.category);
    assign('make', dto.make || (dto.make === undefined ? undefined : null));
    assign('model', dto.model || (dto.model === undefined ? undefined : null));
    assign('variant', dto.variant || (dto.variant === undefined ? undefined : null));
    assign('color', dto.color || (dto.color === undefined ? undefined : null));
    assign('modelYear', dto.modelYear);
    assign('firstRegistrationOn', dto.firstRegistrationOn);
    assign('fuelType', dto.fuelType);
    assign('tankCapacityL', decimal(dto.tankCapacityL));
    assign('batteryCapacityKwh', decimal(dto.batteryCapacityKwh));
    assign('seats', dto.seats);
    assign('grossWeightKg', dto.grossWeightKg);
    assign('co2GKm', dto.co2GKm);
    assign('listPriceGross', decimal(dto.listPriceGross));
    assign('currency', dto.currency === undefined ? undefined : normalizeCurrency(dto.currency));
    assign('ownership', dto.ownership);
    assign('acquiredOn', dto.acquiredOn);
    assign('disposedOn', dto.disposedOn);
    assign('status', dto.status);
    assign('defaultDriverUserId', dto.defaultDriverUserId);
    assign('defaultDriverName', dto.defaultDriverName || (dto.defaultDriverName === undefined ? undefined : null));
    assign('fixedAssetId', dto.fixedAssetId);
    assign('inventoryWarehouseId', dto.inventoryWarehouseId);
    assign('insurer', dto.insurer || (dto.insurer === undefined ? undefined : null));
    assign(
      'insurancePolicyNumber',
      dto.insurancePolicyNumber || (dto.insurancePolicyNumber === undefined ? undefined : null),
    );
    assign(
      'expenseAccountNumber',
      dto.expenseAccountNumber || (dto.expenseAccountNumber === undefined ? undefined : null),
    );
    assign('notes', dto.notes || (dto.notes === undefined ? undefined : null));

    return out;
  }

  private validPlate(value: string): string {
    const plate = normalizeLicensePlate(value);

    if (!isValidLicensePlate(plate)) {
      throw new BadRequestException('Invalid licence plate');
    }

    return plate;
  }

  private validVin(value: string | null | undefined): string | null {
    const vin = normalizeVin(value);

    if (vin && !isValidVin(vin)) {
      throw new BadRequestException('Invalid VIN: 17 characters, digits and letters without I, O and Q');
    }

    return vin;
  }

  private async assertVinFree(
    manager: EntityManager,
    tenantId: string,
    vin: string | null,
    exceptId: string | null,
  ): Promise<void> {
    if (!vin) {
      return;
    }

    const rows: Array<{ id: string }> = await manager.query(
      `SELECT id FROM billing_vehicles WHERE tenant_id = $1 AND vin = $2 AND ($3::uuid IS NULL OR id <> $3::uuid)`,
      [tenantId, vin, exceptId],
    );

    if (rows.length > 0) {
      throw new ConflictException('A vehicle with this VIN already exists');
    }
  }

  /** Referenced driver, fixed asset, warehouse and cost center must belong to the tenant. */
  private async validateLinks(tenantId: string, dto: VehicleFieldsDto): Promise<void> {
    if (dto.defaultDriverUserId) {
      await this.assertUserInTenant(tenantId, dto.defaultDriverUserId);
    }

    if (dto.fixedAssetId) {
      const rows = await this.dataSource.query(
        `SELECT id FROM billing_accounting_fixed_assets WHERE id = $1 AND (tenant_id = $2 OR tenant_id IS NULL)`,
        [dto.fixedAssetId, tenantId],
      );

      if (rows.length === 0) {
        throw new BadRequestException('Unknown fixed asset');
      }
    }

    if (dto.inventoryWarehouseId) {
      const rows = await this.dataSource.query(
        `SELECT id FROM billing_inventory_warehouses WHERE id = $1 AND tenant_id = $2`,
        [dto.inventoryWarehouseId, tenantId],
      );

      if (rows.length === 0) {
        throw new BadRequestException('Unknown inventory warehouse');
      }
    }

    if (dto.costCenterId) {
      const rows = await this.dataSource.query(`SELECT id FROM billing_cost_centers WHERE id = $1 AND tenant_id = $2`, [
        dto.costCenterId,
        tenantId,
      ]);

      if (rows.length === 0) {
        throw new BadRequestException('Unknown cost center');
      }
    }
  }

  async assertUserInTenant(tenantId: string, userId: string): Promise<{ email: string }> {
    const rows: Array<{ email: string }> = await this.dataSource.query(
      `SELECT email FROM users WHERE id = $1 AND tenant_id = $2`,
      [userId, tenantId],
    );

    if (rows.length === 0) {
      throw new BadRequestException('Unknown user');
    }

    return rows[0];
  }

  private async setCostCenter(
    manager: EntityManager,
    tenantId: string,
    vehicleId: string,
    costCenterId: string | null,
  ): Promise<void> {
    if (!costCenterId) {
      await manager.query(`DELETE FROM billing_cost_center_assignments WHERE target_type = $1 AND target_id = $2`, [
        CostCenterAssignmentTarget.VEHICLE,
        vehicleId,
      ]);

      return;
    }

    await manager.query(
      `INSERT INTO billing_cost_center_assignments (tenant_id, target_type, target_id, cost_center_id)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (target_type, target_id)
       DO UPDATE SET cost_center_id = EXCLUDED.cost_center_id, tenant_id = EXCLUDED.tenant_id, updated_at = now()`,
      [tenantId, CostCenterAssignmentTarget.VEHICLE, vehicleId, costCenterId],
    );
  }
}
