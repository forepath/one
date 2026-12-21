import { normalizeCurrency } from '@forepath/shared/shared/util-currency';
import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { DataSource, type EntityManager } from 'typeorm';

import { ACCOUNTING_POSTING_PORT, type AccountingPostingPort } from '../../accounting/ports/accounting-posting.port';
import { InventoryNumberSequencesRepository } from '../../inventory/repositories/inventory-number-sequences.repository';
import { toVehicleFuelEntryWebhookPayload } from '../../notifications/billing-notification.payloads';
import { BillingNotificationPublisher } from '../../notifications/billing-notification.publisher';
import {
  VehicleEnergyType,
  VehicleEnergyUnit,
  VehicleFuelKind,
  VehicleFuelPaymentMethod,
} from '../constants/vehicle.constants';
import type {
  CreateVehicleFuelEntryDto,
  PaginatedVehicleResponseDto,
  UpdateVehicleFuelEntryDto,
  VehicleFuelEntryResponseDto,
  VehicleFuelListQueryDto,
} from '../dto/vehicle.dto';
import { VehicleFuelEntryEntity } from '../entities/vehicle-fuel-entry.entity';
import { roundCoordinate } from '../utils/geo.util';
import {
  likeTerm,
  publishVehicleEvent,
  roundMoney,
  toNumberOrNull,
  type VehicleViewScope,
} from '../utils/vehicle-scope.util';

import { VehiclesService } from './vehicles.service';

/** Units that fit an energy type (litres for liquid fuels, kWh for electricity, kg for gases / hydrogen). */
const UNITS_BY_ENERGY: Record<string, VehicleEnergyUnit[]> = {
  [VehicleEnergyType.PETROL]: [VehicleEnergyUnit.LITRE],
  [VehicleEnergyType.DIESEL]: [VehicleEnergyUnit.LITRE],
  [VehicleEnergyType.ADBLUE]: [VehicleEnergyUnit.LITRE],
  [VehicleEnergyType.LPG]: [VehicleEnergyUnit.LITRE, VehicleEnergyUnit.KG],
  [VehicleEnergyType.CNG]: [VehicleEnergyUnit.KG],
  [VehicleEnergyType.LNG]: [VehicleEnergyUnit.KG],
  [VehicleEnergyType.HYDROGEN]: [VehicleEnergyUnit.KG],
  [VehicleEnergyType.ELECTRICITY]: [VehicleEnergyUnit.KWH],
  [VehicleEnergyType.OTHER]: [VehicleEnergyUnit.LITRE, VehicleEnergyUnit.KWH, VehicleEnergyUnit.KG],
};

interface FuelRow {
  id: string;
  license_plate: string | null;
  supplier_invoice_number: string | null;
  attachment_count: string;
  consumption: string | null;
}

/**
 * Refuelling and charging. An entry is an expense document: immutable once recorded (void it and record it again);
 * unless a supplier invoice covers it (fuel card statement), it books the net amount to the vehicle's cost center and,
 * with accounting enabled, vehicle costs + input VAT against cash / bank / owner contributions.
 */
@Injectable()
export class VehicleFuelService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly vehicles: VehiclesService,
    private readonly numberSequences: InventoryNumberSequencesRepository,
    @Optional() private readonly publisher?: BillingNotificationPublisher,
    @Optional() @Inject(ACCOUNTING_POSTING_PORT) private readonly posting?: AccountingPostingPort,
  ) {}

  async list(
    scope: VehicleViewScope,
    query: VehicleFuelListQueryDto,
  ): Promise<PaginatedVehicleResponseDto<VehicleFuelEntryResponseDto>> {
    const limit = query.limit ?? 50;
    const offset = query.offset ?? 0;
    const qb = this.dataSource.getRepository(VehicleFuelEntryEntity).createQueryBuilder('f');

    if (scope.tenantFilter !== null) {
      qb.where('f.tenant_id = :tenantId', { tenantId: scope.tenantFilter });
    }

    if (query.vehicleId) {
      qb.andWhere('f.vehicle_id = :vehicleId', { vehicleId: query.vehicleId });
    }

    if (query.driverUserId) {
      qb.andWhere('f.driver_user_id = :driverUserId', { driverUserId: query.driverUserId });
    }

    if (query.from) {
      qb.andWhere('f.fueled_at >= :from', { from: new Date(query.from) });
    }

    if (query.to) {
      qb.andWhere('f.fueled_at <= :to', { to: new Date(query.to) });
    }

    if (query.search?.trim()) {
      qb.andWhere(
        `(f.entry_number ILIKE :term OR f.station ILIKE :term OR f.address ILIKE :term OR f.driver_name ILIKE :term
          OR EXISTS (SELECT 1 FROM billing_vehicles sv WHERE sv.id = f.vehicle_id AND sv.license_plate ILIKE :term))`,
        { term: likeTerm(query.search) },
      );
    }

    const [rows, total] = await qb.orderBy('f.fueled_at', 'DESC').skip(offset).take(limit).getManyAndCount();

    return { items: await this.mapMany(rows), total, limit, offset };
  }

  async get(scope: VehicleViewScope, id: string): Promise<VehicleFuelEntryResponseDto> {
    return (await this.mapMany([await this.findInScope(scope, id)]))[0];
  }

  async findInScope(scope: VehicleViewScope, id: string): Promise<VehicleFuelEntryEntity> {
    const entry = await this.dataSource.getRepository(VehicleFuelEntryEntity).findOne({ where: { id } });

    if (!entry || (scope.tenantFilter !== null && entry.tenantId !== scope.tenantFilter)) {
      throw new NotFoundException('Fuel entry not found');
    }

    return entry;
  }

  async create(
    tenantId: string,
    userId: string | null,
    dto: CreateVehicleFuelEntryDto,
  ): Promise<VehicleFuelEntryResponseDto> {
    const vehicle = await this.vehicles.findForTenant(tenantId, dto.vehicleId);
    const kind =
      dto.kind ?? (dto.energyType === VehicleEnergyType.ELECTRICITY ? VehicleFuelKind.CHARGING : VehicleFuelKind.FUEL);

    if (!(UNITS_BY_ENERGY[dto.energyType] ?? []).includes(dto.unit as VehicleEnergyUnit)) {
      throw new BadRequestException(`Unit ${dto.unit} does not fit energy type ${dto.energyType}`);
    }

    if ((kind === VehicleFuelKind.CHARGING) !== (dto.energyType === VehicleEnergyType.ELECTRICITY)) {
      throw new BadRequestException('Charging entries are electricity, refuelling entries any other energy type');
    }

    const fueledAt = new Date(dto.fueledAt);

    if (fueledAt.getTime() > Date.now() + 15 * 60_000) {
      throw new BadRequestException('Fuel entries cannot be dated in the future');
    }

    if (dto.driverUserId) {
      await this.vehicles.assertUserInTenant(tenantId, dto.driverUserId);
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

    if (dto.supplierInvoiceId) {
      await this.assertSupplierInvoice(tenantId, dto.supplierInvoiceId);
    }

    const gross = roundMoney(dto.amountGross);
    const rate = dto.vatRate ?? 0;
    const net = roundMoney(gross / (1 + rate / 100));
    const vat = roundMoney(gross - net);
    const paymentMethod = dto.supplierInvoiceId
      ? VehicleFuelPaymentMethod.SUPPLIER_INVOICE
      : (dto.paymentMethod ?? VehicleFuelPaymentMethod.BANK);
    const entry = await this.dataSource.transaction(async (manager) => {
      const { number, numberScope } = await this.numberSequences.nextDocumentNumber(
        'FUE',
        fueledAt.getUTCFullYear(),
        manager,
      );
      const saved = await manager.getRepository(VehicleFuelEntryEntity).save(
        manager.getRepository(VehicleFuelEntryEntity).create({
          tenantId,
          vehicleId: vehicle.id,
          entryNumber: number,
          numberScope,
          kind,
          energyType: dto.energyType,
          fueledAt,
          quantity: dto.quantity.toFixed(3),
          unit: dto.unit,
          odometerKm: dto.odometerKm ?? null,
          fullTank: dto.fullTank ?? true,
          amountGross: gross.toFixed(2),
          vatRate: rate.toFixed(2),
          amountNet: net.toFixed(2),
          vatAmount: vat.toFixed(2),
          currency: normalizeCurrency(dto.currency ?? vehicle.currency),
          paymentMethod,
          station: dto.station ?? null,
          address: dto.address ?? null,
          lat: typeof dto.lat === 'number' ? roundCoordinate(dto.lat).toFixed(6) : null,
          lon: typeof dto.lon === 'number' ? roundCoordinate(dto.lon).toFixed(6) : null,
          driverUserId: dto.driverUserId ?? null,
          driverName: dto.driverName ?? null,
          costCenterId: dto.costCenterId ?? null,
          supplierInvoiceId: dto.supplierInvoiceId ?? null,
          notes: dto.notes ?? null,
          createdByUserId: userId,
        }),
      );

      await this.vehicles.recordOdometer(manager, vehicle.id, saved.odometerKm, fueledAt);
      // Same transaction as the business change (savepoint inside; never throws).
      await this.posting?.onVehicleFuelEntryBooked?.(manager, saved.id);

      return saved;
    });
    const response = (await this.mapMany([entry]))[0];

    publishVehicleEvent(this.publisher, tenantId, 'vehicle.fuel_entry.created', {
      fuelEntry: toVehicleFuelEntryWebhookPayload(response),
    });

    return response;
  }

  /** Notes stay editable. A fuel card entry may be linked to its supplier invoice once that arrives. */
  async update(tenantId: string, id: string, dto: UpdateVehicleFuelEntryDto): Promise<VehicleFuelEntryResponseDto> {
    const entry = await this.dataSource.transaction(async (manager) => {
      const current = await this.lock(manager, tenantId, id);

      if (dto.supplierInvoiceId !== undefined) {
        if (current.paymentMethod !== VehicleFuelPaymentMethod.SUPPLIER_INVOICE) {
          throw new BadRequestException(
            'Only entries paid by supplier invoice (fuel card) can be linked to a supplier invoice later',
          );
        }

        if (dto.supplierInvoiceId) {
          await this.assertSupplierInvoice(tenantId, dto.supplierInvoiceId);
        }

        current.supplierInvoiceId = dto.supplierInvoiceId;
      }

      if (dto.notes !== undefined) {
        current.notes = dto.notes;
      }

      return await manager.getRepository(VehicleFuelEntryEntity).save(current);
    });
    const response = (await this.mapMany([entry]))[0];

    publishVehicleEvent(this.publisher, tenantId, 'vehicle.fuel_entry.updated', {
      fuelEntry: toVehicleFuelEntryWebhookPayload(response),
    });

    return response;
  }

  async void(tenantId: string, id: string, reason: string): Promise<VehicleFuelEntryResponseDto> {
    const entry = await this.dataSource.transaction(async (manager) => {
      const current = await this.lock(manager, tenantId, id);

      if (current.voidedAt) {
        throw new ConflictException('The fuel entry is already voided');
      }

      current.voidedAt = new Date();
      current.voidReason = reason;

      const saved = await manager.getRepository(VehicleFuelEntryEntity).save(current);

      await this.posting?.onVehicleFuelEntryVoided?.(manager, saved.id);

      return saved;
    });
    const response = (await this.mapMany([entry]))[0];

    publishVehicleEvent(this.publisher, tenantId, 'vehicle.fuel_entry.voided', {
      fuelEntry: toVehicleFuelEntryWebhookPayload(response),
    });

    return response;
  }

  private async lock(manager: EntityManager, tenantId: string, id: string): Promise<VehicleFuelEntryEntity> {
    const entry = await manager
      .getRepository(VehicleFuelEntryEntity)
      .createQueryBuilder('f')
      .setLock('pessimistic_write')
      .where('f.id = :id AND f.tenant_id = :tenantId', { id, tenantId })
      .getOne();

    if (!entry) {
      throw new NotFoundException('Fuel entry not found');
    }

    return entry;
  }

  private async assertSupplierInvoice(tenantId: string, supplierInvoiceId: string): Promise<void> {
    const rows = await this.dataSource.query(
      `SELECT s.id FROM billing_supplier_invoices s JOIN billing_supplier_profiles p ON p.id = s.supplier_id
        WHERE s.id = $1 AND p.tenant_id = $2`,
      [supplierInvoiceId, tenantId],
    );

    if (rows.length === 0) {
      throw new BadRequestException('Unknown supplier invoice');
    }
  }

  async mapMany(entries: VehicleFuelEntryEntity[]): Promise<VehicleFuelEntryResponseDto[]> {
    if (entries.length === 0) {
      return [];
    }

    // Consumption since the previous full refuel of the same energy unit: everything refuelled after it (incl. this
    // entry) divided by the distance between both odometer readings.
    const rows: FuelRow[] = await this.dataSource.query(
      `SELECT f.id, v.license_plate, s.invoice_number AS supplier_invoice_number,
              (SELECT COUNT(*) FROM billing_vehicle_attachments a WHERE a.owner_type = 'fuel_entry' AND a.owner_id = f.id) AS attachment_count,
              (SELECT CASE WHEN f.full_tank AND f.odometer_km IS NOT NULL AND prev.odometer_km IS NOT NULL
                                AND f.odometer_km > prev.odometer_km
                           THEN ROUND((SELECT SUM(x.quantity) FROM billing_vehicle_fuel_entries x
                                        WHERE x.vehicle_id = f.vehicle_id AND x.unit = f.unit AND x.voided_at IS NULL
                                          AND x.fueled_at > prev.fueled_at AND x.fueled_at <= f.fueled_at)
                                      * 100.0 / (f.odometer_km - prev.odometer_km), 2) END
                 FROM billing_vehicle_fuel_entries prev
                WHERE prev.vehicle_id = f.vehicle_id AND prev.unit = f.unit AND prev.full_tank AND prev.voided_at IS NULL
                  AND prev.odometer_km IS NOT NULL AND prev.fueled_at < f.fueled_at
                ORDER BY prev.fueled_at DESC LIMIT 1) AS consumption
         FROM billing_vehicle_fuel_entries f
         JOIN billing_vehicles v ON v.id = f.vehicle_id
         LEFT JOIN billing_supplier_invoices s ON s.id = f.supplier_invoice_id
        WHERE f.id = ANY($1::uuid[])`,
      [entries.map((e) => e.id)],
    );
    const extras = new Map(rows.map((row) => [row.id, row]));

    return entries.map((e) => {
      const extra = extras.get(e.id);

      return {
        id: e.id,
        tenantId: e.tenantId,
        vehicleId: e.vehicleId,
        licensePlate: extra?.license_plate ?? null,
        entryNumber: e.entryNumber,
        kind: e.kind,
        energyType: e.energyType,
        fueledAt: e.fueledAt,
        quantity: Number(e.quantity),
        unit: e.unit,
        odometerKm: e.odometerKm,
        fullTank: e.fullTank,
        amountGross: Number(e.amountGross),
        vatRate: Number(e.vatRate),
        amountNet: Number(e.amountNet),
        vatAmount: Number(e.vatAmount),
        currency: e.currency,
        paymentMethod: e.paymentMethod,
        station: e.station,
        address: e.address,
        lat: toNumberOrNull(e.lat),
        lon: toNumberOrNull(e.lon),
        driverUserId: e.driverUserId,
        driverName: e.driverName,
        costCenterId: e.costCenterId,
        supplierInvoiceId: e.supplierInvoiceId,
        supplierInvoiceNumber: extra?.supplier_invoice_number ?? null,
        booksExpense:
          !e.voidedAt && !e.supplierInvoiceId && e.paymentMethod !== VehicleFuelPaymentMethod.SUPPLIER_INVOICE,
        consumptionPer100Km: toNumberOrNull(extra?.consumption),
        notes: e.notes,
        voidedAt: e.voidedAt,
        voidReason: e.voidReason,
        attachmentCount: Number(extra?.attachment_count ?? 0),
        createdAt: e.createdAt,
      };
    });
  }
}
