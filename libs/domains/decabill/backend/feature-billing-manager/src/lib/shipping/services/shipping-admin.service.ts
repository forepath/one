import { AUDIT_LOGS, type AuditLogsApi } from '@decabill/platform-api';
import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { normalizeCurrency } from '@forepath/shared/shared/util-currency';
import { Inject, BadRequestException, Injectable } from '@nestjs/common';
import { DataSource, EntityManager, In } from 'typeorm';

import { CatalogPriceTargetType } from '../../constants/catalog-price.constants';
import { CatalogPricesRepository } from '../../repositories/catalog-prices.repository';
import { CatalogPricesService } from '../../services/catalog-prices.service';
import { SHIPPING_MAX_ZONES } from '../constants/shipping.constants';
import type { ShippingRateInputDto, ShippingZoneDto, ShippingZoneInputDto } from '../dto/shipping.dto';
import { ShippingRateEntity } from '../entities/shipping-rate.entity';
import { ShippingZoneEntity } from '../entities/shipping-zone.entity';
import { ShippingZonesRepository } from '../repositories/shipping-zones.repository';

const toNumberOrNull = (value: string | number | null | undefined) =>
  value === null || value === undefined ? null : Number(value);

/**
 * Administration of shipping zones and their weight brackets (current tenant). A country belongs to at most one
 * zone; each zone has exactly one bracket per maximum weight and at most one open bracket (any weight). Rates keep
 * their id (and explicit currency prices) when the zone is saved with it.
 */
@Injectable()
export class ShippingAdminService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly zones: ShippingZonesRepository,
    private readonly catalogPricesService: CatalogPricesService,
    private readonly catalogPrices: CatalogPricesRepository,
    @Inject(AUDIT_LOGS) private readonly auditLog: AuditLogsApi,
  ) {}

  async list(): Promise<ShippingZoneDto[]> {
    return await this.toResponses(await this.zones.findAll());
  }

  async get(id: string): Promise<ShippingZoneDto> {
    return (await this.toResponses([await this.zones.findByIdOrThrow(id)]))[0]!;
  }

  async create(dto: ShippingZoneInputDto, actorUserId?: string): Promise<ShippingZoneDto> {
    if ((await this.zones.countZones()) >= SHIPPING_MAX_ZONES) {
      throw new BadRequestException(`At most ${SHIPPING_MAX_ZONES} shipping zones`);
    }

    const id = await this.dataSource.transaction(async (manager) => {
      const countries = await this.validate(dto, null, manager);
      const zone = await manager.getRepository(ShippingZoneEntity).save(
        manager.getRepository(ShippingZoneEntity).create({
          tenantId: getRequiredTenantId(),
          ...this.zoneFields(dto, countries),
        }),
      );

      await this.saveRates(zone, dto.rates, manager);
      await this.saveThresholdPrices(zone, dto, manager);

      return zone.id;
    });

    await this.audit('shipping_zone.created', id, actorUserId);

    return await this.get(id);
  }

  async update(id: string, dto: ShippingZoneInputDto, actorUserId?: string): Promise<ShippingZoneDto> {
    await this.dataSource.transaction(async (manager) => {
      const zone = await this.zones.findByIdOrThrow(id, manager);
      const countries = await this.validate(dto, zone.id, manager);

      Object.assign(zone, this.zoneFields(dto, countries));
      await manager.getRepository(ShippingZoneEntity).save(zone);
      await this.saveRates(zone, dto.rates, manager);
      await this.saveThresholdPrices(zone, dto, manager);
    });

    await this.audit('shipping_zone.updated', id, actorUserId);

    return await this.get(id);
  }

  async delete(id: string, actorUserId?: string): Promise<void> {
    await this.dataSource.transaction(async (manager) => {
      const zone = await this.zones.findByIdOrThrow(id, manager);
      const rates = await this.zones.ratesOf([zone.id], manager);

      for (const rate of rates) {
        await this.catalogPrices.deleteForTarget(CatalogPriceTargetType.SHIPPING_RATE, rate.id, manager);
      }

      await this.catalogPrices.deleteForTarget(CatalogPriceTargetType.SHIPPING_ZONE, zone.id, manager);
      await manager.getRepository(ShippingRateEntity).delete({ zoneId: zone.id, tenantId: zone.tenantId });
      await manager.getRepository(ShippingZoneEntity).delete({ id: zone.id, tenantId: zone.tenantId });
    });

    await this.audit('shipping_zone.deleted', id, actorUserId);
  }

  private zoneFields(dto: ShippingZoneInputDto, countries: string[]): Partial<ShippingZoneEntity> {
    return {
      name: dto.name.trim(),
      countries,
      currency: normalizeCurrency(dto.currency),
      freeFromNet: dto.freeFromNet === null || dto.freeFromNet === undefined ? null : String(dto.freeFromNet),
      isActive: dto.isActive ?? true,
      position: dto.position ?? 0,
    };
  }

  /** Countries (deduplicated) not used by another zone; weight brackets unique with at most one open bracket. */
  private async validate(dto: ShippingZoneInputDto, zoneId: string | null, manager: EntityManager): Promise<string[]> {
    if (!dto.name?.trim()) {
      throw new BadRequestException('Enter a name');
    }

    const countries = [...new Set(dto.countries)].sort();
    const others = (
      await manager.getRepository(ShippingZoneEntity).find({ where: { tenantId: getRequiredTenantId() } })
    ).filter((zone) => zone.id !== zoneId);
    const taken = countries.filter((country) => others.some((zone) => zone.countries.includes(country)));

    if (taken.length > 0) {
      throw new BadRequestException(`Already in another shipping zone: ${taken.join(', ')}`);
    }

    const weights = dto.rates.map((rate) =>
      rate.maxWeightKg === null || rate.maxWeightKg === undefined ? null : Number(rate.maxWeightKg),
    );

    if (weights.filter((weight) => weight === null).length > 1) {
      throw new BadRequestException('Only one rate can apply to any weight');
    }

    if (
      new Set(weights.filter((weight) => weight !== null)).size !== weights.filter((weight) => weight !== null).length
    ) {
      throw new BadRequestException('Each maximum weight can only be used once');
    }

    return countries;
  }

  /** Replaces the zone's brackets: kept ids update in place (with their currency prices), others are removed. */
  private async saveRates(
    zone: ShippingZoneEntity,
    inputs: ShippingRateInputDto[],
    manager: EntityManager,
  ): Promise<void> {
    const repository = manager.getRepository(ShippingRateEntity);
    const existing = await this.zones.ratesOf([zone.id], manager);
    const keep = new Set(inputs.map((input) => input.id).filter((id): id is string => !!id));

    for (const id of keep) {
      if (!existing.some((rate) => rate.id === id)) {
        throw new BadRequestException('A rate does not belong to this shipping zone');
      }
    }

    const removed = existing.filter((rate) => !keep.has(rate.id)).map((rate) => rate.id);

    for (const id of removed) {
      await this.catalogPrices.deleteForTarget(CatalogPriceTargetType.SHIPPING_RATE, id, manager);
    }

    if (removed.length > 0) {
      await repository.delete({ id: In(removed), tenantId: zone.tenantId });
    }

    for (const input of inputs) {
      const fields = {
        maxWeightKg: input.maxWeightKg === null || input.maxWeightKg === undefined ? null : String(input.maxWeightKg),
        priceNet: String(input.priceNet),
      };
      const rate = input.id
        ? await repository.save({ ...existing.find((candidate) => candidate.id === input.id)!, ...fields })
        : await repository.save(repository.create({ tenantId: zone.tenantId, zoneId: zone.id, ...fields }));

      if (input.prices !== undefined) {
        await this.catalogPricesService.replaceAll(
          CatalogPriceTargetType.SHIPPING_RATE,
          rate.id,
          input.prices,
          manager,
          zone.currency,
        );
      }
    }
  }

  /** Fixed thresholds per currency: replaced when sent, removed together with the threshold. */
  private async saveThresholdPrices(
    zone: ShippingZoneEntity,
    dto: ShippingZoneInputDto,
    manager: EntityManager,
  ): Promise<void> {
    if (zone.freeFromNet === null || zone.freeFromNet === undefined) {
      await this.catalogPrices.deleteForTarget(CatalogPriceTargetType.SHIPPING_ZONE, zone.id, manager);

      return;
    }

    if (dto.freeFromPrices !== undefined) {
      await this.catalogPricesService.replaceAll(
        CatalogPriceTargetType.SHIPPING_ZONE,
        zone.id,
        dto.freeFromPrices,
        manager,
        zone.currency,
      );
    }
  }

  private async toResponses(zones: ShippingZoneEntity[]): Promise<ShippingZoneDto[]> {
    const rates = await this.zones.ratesOf(zones.map((zone) => zone.id));
    const prices = await this.catalogPricesService.listForTargets(
      CatalogPriceTargetType.SHIPPING_RATE,
      rates.map((rate) => rate.id),
    );
    const thresholds = await this.catalogPricesService.listForTargets(
      CatalogPriceTargetType.SHIPPING_ZONE,
      zones.map((zone) => zone.id),
    );

    return zones.map((zone) => ({
      id: zone.id,
      name: zone.name,
      countries: [...zone.countries].sort(),
      currency: zone.currency,
      freeFromNet: toNumberOrNull(zone.freeFromNet),
      freeFromPrices:
        zone.freeFromNet === null || zone.freeFromNet === undefined ? [] : (thresholds.get(zone.id) ?? []),
      isActive: zone.isActive,
      position: zone.position,
      rates: rates
        .filter((rate) => rate.zoneId === zone.id)
        .sort((a, b) => (toNumberOrNull(a.maxWeightKg) ?? Infinity) - (toNumberOrNull(b.maxWeightKg) ?? Infinity))
        .map((rate) => ({
          id: rate.id,
          maxWeightKg: toNumberOrNull(rate.maxWeightKg),
          priceNet: Number(rate.priceNet),
          prices: prices.get(rate.id) ?? [],
        })),
      createdAt: zone.createdAt,
      updatedAt: zone.updatedAt,
    }));
  }

  private async audit(message: string, zoneId: string, actorUserId?: string): Promise<void> {
    await this.auditLog.log({
      process: 'shipping',
      level: 'info',
      message,
      userId: actorUserId,
      context: { zoneId },
    });
  }
}
