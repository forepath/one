import { BadRequestException, Injectable, Optional } from '@nestjs/common';

import { CatalogPriceTargetType, CUSTOMER_CLOUD_CATALOG_TARGET } from '../constants/catalog-price.constants';
import type { MeterAttachmentSource } from '../constants/meter-attachment.constants';
import type { CatalogPriceInputDto } from '../dto/catalog-price.dto';
import { assertDeclaredMeterCollectionInterval, type DeclaredMeterDefinition } from '../dto/declared-meter.dto';
import type { AttachedMeterResponseDto, MeterResponseDto } from '../dto/meter-response.dto';
import type { CreateMeterDto, UpdateMeterDto } from '../dto/meter.dto';
import type { AddonMeterEntity } from '../entities/addon-meter.entity';
import type { AddonEntity } from '../entities/addon.entity';
import type { MeterEntity } from '../entities/meter.entity';
import type { ServicePlanMeterEntity } from '../entities/service-plan-meter.entity';
import type { ServiceTypeMeterEntity } from '../entities/service-type-meter.entity';
import type { ServiceTypeEntity } from '../entities/service-type.entity';
import { BillingNotificationPublisher } from '../notifications/billing-notification.publisher';
import { AddonMetersRepository } from '../repositories/addon-meters.repository';
import { MetersRepository } from '../repositories/meters.repository';
import { ServicePlanMetersRepository } from '../repositories/service-plan-meters.repository';
import { ServiceTypeMetersRepository } from '../repositories/service-type-meters.repository';
import { UsageRecordsRepository } from '../repositories/usage-records.repository';
import { mapMeterToSearchDocument } from '../search/billing-search-document.mapper';
import { BillingSearchIndexService } from '../search/billing-search-index.service';
import { resolveEffectiveIncludedUsage, resolveEffectiveUnitPriceNet } from '../utils/meter-aggregation.util';
import { resolveServiceTypeAllowedProviders } from '../utils/provider-selection.utils';

import { AddonModuleRegistryService } from './addon-module-registry.service';
import { CatalogPricesService } from './catalog-prices.service';
import { ProviderRegistryService } from './provider-registry.service';

type MeterLinkEntity = ServicePlanMeterEntity | AddonMeterEntity | ServiceTypeMeterEntity;

function toNullableNumericColumn(value: number | null | undefined): string | null {
  if (value === undefined || value === null) {
    return null;
  }

  return String(value);
}

function patchNullableNumericColumn(
  value: number | null | undefined,
  existing: string | null | undefined,
): string | null {
  if (value === undefined) {
    return existing ?? null;
  }

  if (value === null) {
    return null;
  }

  return String(value);
}

/**
 * Customer cloud fields of an attached meter: own overrides, and the effective values on customer cloud
 * subscriptions (override, else standard; provider-sourced meters are not charged without an override because the
 * customer pays the provider directly).
 */
export function customerCloudMeterFields(
  link: Pick<MeterLinkEntity, 'customerCloudUnitPriceNet' | 'customerCloudIncludedUsage'>,
  standard: { source: MeterAttachmentSource; effectiveUnitPriceNet: number; effectiveIncludedUsage: number },
): Pick<
  AttachedMeterResponseDto,
  | 'customerCloudUnitPriceNetOverride'
  | 'customerCloudIncludedUsageOverride'
  | 'customerCloudEffectiveUnitPriceNet'
  | 'customerCloudEffectiveIncludedUsage'
> {
  const unitOverride =
    link.customerCloudUnitPriceNet === null || link.customerCloudUnitPriceNet === undefined
      ? null
      : Number(link.customerCloudUnitPriceNet);
  const usageOverride =
    link.customerCloudIncludedUsage === null || link.customerCloudIncludedUsage === undefined
      ? null
      : Number(link.customerCloudIncludedUsage);

  return {
    customerCloudUnitPriceNetOverride: unitOverride,
    customerCloudIncludedUsageOverride: usageOverride,
    customerCloudEffectiveUnitPriceNet:
      unitOverride ?? (standard.source === 'provider' ? 0 : standard.effectiveUnitPriceNet),
    customerCloudEffectiveIncludedUsage: usageOverride ?? standard.effectiveIncludedUsage,
  };
}

@Injectable()
export class MeterService {
  constructor(
    private readonly metersRepository: MetersRepository,
    private readonly servicePlanMetersRepository: ServicePlanMetersRepository,
    private readonly addonMetersRepository: AddonMetersRepository,
    private readonly serviceTypeMetersRepository: ServiceTypeMetersRepository,
    private readonly usageRecordsRepository: UsageRecordsRepository,
    private readonly billingNotificationPublisher: BillingNotificationPublisher,
    private readonly addonModuleRegistry: AddonModuleRegistryService,
    private readonly providerRegistry: ProviderRegistryService,
    private readonly billingSearchIndexService: BillingSearchIndexService,
    @Optional() private readonly catalogPrices?: CatalogPricesService,
  ) {}

  mapMeterToResponse(row: MeterEntity): MeterResponseDto {
    return {
      id: row.id,
      key: row.key,
      name: row.name,
      description: row.description ?? null,
      unitLabel: row.unitLabel ?? null,
      aggregator: row.aggregator,
      defaultUnitPriceNet: Number(row.defaultUnitPriceNet),
      defaultIncludedUsage: Number(row.defaultIncludedUsage ?? 0),
      isActive: row.isActive,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }

  mapAttachedMeter(
    link: MeterLinkEntity,
    meter: MeterEntity,
    options?: { inherited?: boolean },
  ): AttachedMeterResponseDto {
    const defaultUnitPriceNet = Number(meter.defaultUnitPriceNet);
    const unitPriceNetOverride =
      link.unitPriceNet === null || link.unitPriceNet === undefined ? null : Number(link.unitPriceNet);
    const defaultIncludedUsage = Number(meter.defaultIncludedUsage ?? 0);
    const includedUsageOverride =
      link.includedUsage === null || link.includedUsage === undefined ? null : Number(link.includedUsage);

    return {
      attachmentId: link.id,
      meterId: meter.id,
      key: meter.key,
      name: meter.name,
      description: meter.description ?? null,
      unitLabel: meter.unitLabel ?? null,
      aggregator: meter.aggregator,
      defaultUnitPriceNet,
      unitPriceNetOverride,
      effectiveUnitPriceNet: resolveEffectiveUnitPriceNet(unitPriceNetOverride, defaultUnitPriceNet),
      defaultIncludedUsage,
      includedUsageOverride,
      effectiveIncludedUsage: resolveEffectiveIncludedUsage(includedUsageOverride, defaultIncludedUsage),
      isActive: meter.isActive,
      source: link.source ?? 'manual',
      required: link.required === true,
      inherited: options?.inherited === true ? true : undefined,
      ...customerCloudMeterFields(link, {
        source: link.source ?? 'manual',
        effectiveUnitPriceNet: resolveEffectiveUnitPriceNet(unitPriceNetOverride, defaultUnitPriceNet),
        effectiveIncludedUsage: resolveEffectiveIncludedUsage(includedUsageOverride, defaultIncludedUsage),
      }),
    };
  }

  /**
   * Customer cloud override of an attached meter (unit price, included usage, explicit prices in other currencies of
   * the customer cloud price set). Fields left undefined stay unchanged; null clears them. Explicit prices need an own
   * customer cloud unit price and are removed with it.
   */
  async applyCustomerCloudOverride(
    kind: 'service_plan' | 'service_type' | 'addon',
    attached: AttachedMeterResponseDto,
    input: {
      customerCloudUnitPriceNet?: number | null;
      customerCloudIncludedUsage?: number | null;
      customerCloudPrices?: CatalogPriceInputDto[] | null;
    },
  ): Promise<AttachedMeterResponseDto> {
    const attachmentId = attached.attachmentId;
    const standardTarget =
      kind === 'service_plan'
        ? CatalogPriceTargetType.SERVICE_PLAN_METER
        : kind === 'service_type'
          ? CatalogPriceTargetType.SERVICE_TYPE_METER
          : CatalogPriceTargetType.ADDON_METER;
    const targetType = CUSTOMER_CLOUD_CATALOG_TARGET[standardTarget]!;

    if (
      !attachmentId ||
      (input.customerCloudUnitPriceNet === undefined &&
        input.customerCloudIncludedUsage === undefined &&
        input.customerCloudPrices === undefined)
    ) {
      return attached;
    }

    const repository =
      kind === 'service_plan'
        ? this.servicePlanMetersRepository
        : kind === 'service_type'
          ? this.serviceTypeMetersRepository
          : this.addonMetersRepository;
    const nextUnitPrice =
      input.customerCloudUnitPriceNet !== undefined
        ? input.customerCloudUnitPriceNet
        : (attached.customerCloudUnitPriceNetOverride ?? null);

    this.validateOverridePrices(targetType, input.customerCloudPrices, nextUnitPrice !== null);

    const updated = await (repository as ServicePlanMetersRepository).update(attachmentId, {
      ...(input.customerCloudUnitPriceNet !== undefined
        ? { customerCloudUnitPriceNet: toNullableNumericColumn(input.customerCloudUnitPriceNet) }
        : {}),
      ...(input.customerCloudIncludedUsage !== undefined
        ? { customerCloudIncludedUsage: toNullableNumericColumn(input.customerCloudIncludedUsage) }
        : {}),
    });

    if (this.catalogPrices) {
      if (nextUnitPrice === null) {
        await this.catalogPrices.deleteForTarget(targetType, attachmentId);
      } else if (input.customerCloudPrices !== undefined) {
        await this.catalogPrices.replaceAll(targetType, attachmentId, input.customerCloudPrices ?? []);
      }
    }

    const [withPrices] = await this.withOverridePrices(standardTarget, [
      {
        ...attached,
        ...customerCloudMeterFields(updated, {
          source: attached.source,
          effectiveUnitPriceNet: attached.effectiveUnitPriceNet,
          effectiveIncludedUsage: attached.effectiveIncludedUsage,
        }),
      },
    ]);

    return withPrices ?? attached;
  }

  /**
   * Adds the explicit per-currency prices of the override rows (`prices`, sorted by currency; empty when the row has
   * none or no own unit price) to attached meters of one kind of link.
   */
  async withOverridePrices(
    targetType: CatalogPriceTargetType,
    meters: AttachedMeterResponseDto[],
  ): Promise<AttachedMeterResponseDto[]> {
    if (!this.catalogPrices || meters.length === 0) {
      return meters;
    }

    const ids = meters.map((meter) => meter.attachmentId).filter((id): id is string => !!id);
    const prices = await this.catalogPrices.listForTargets(targetType, ids);
    const customerCloudTarget = CUSTOMER_CLOUD_CATALOG_TARGET[targetType];
    const customerCloudPrices = customerCloudTarget
      ? await this.catalogPrices.listForTargets(customerCloudTarget, ids)
      : undefined;

    return meters.map((meter) => ({
      ...meter,
      prices: (meter.attachmentId ? prices.get(meter.attachmentId) : undefined) ?? [],
      ...(customerCloudPrices
        ? { customerCloudPrices: (meter.attachmentId ? customerCloudPrices.get(meter.attachmentId) : undefined) ?? [] }
        : {}),
    }));
  }

  /** Validates explicit override prices before anything is written (see `CatalogPricesService.validatePrice`). */
  private validateOverridePrices(
    targetType: CatalogPriceTargetType,
    prices: CatalogPriceInputDto[] | null | undefined,
    hasOverride: boolean,
  ): void {
    if (!this.catalogPrices || !prices) {
      return;
    }

    if (prices.length > 0 && !hasOverride) {
      throw new BadRequestException('Prices in other currencies need an own unit price on this meter link');
    }

    const seen = new Set<string>();

    for (const price of prices) {
      const { currency } = this.catalogPrices.validatePrice(targetType, price.currency, price.amount);

      if (seen.has(currency)) {
        throw new BadRequestException(`Currency ${currency} is listed more than once`);
      }

      seen.add(currency);
    }
  }

  /**
   * Stores the explicit per-currency prices of an override row: replaced when `prices` was sent, removed when the
   * row has no own unit price (it then uses the meter's prices). Returns the attached meter with `prices`.
   */
  private async saveOverridePrices(
    targetType: CatalogPriceTargetType,
    attached: AttachedMeterResponseDto,
    prices: CatalogPriceInputDto[] | null | undefined,
  ): Promise<AttachedMeterResponseDto> {
    if (!this.catalogPrices || !attached.attachmentId) {
      return attached;
    }

    if (attached.unitPriceNetOverride === null || attached.unitPriceNetOverride === undefined) {
      await this.catalogPrices.deleteForTarget(targetType, attached.attachmentId);
    } else if (prices !== undefined) {
      await this.catalogPrices.replaceAll(targetType, attached.attachmentId, prices ?? []);
    }

    const [withPrices] = await this.withOverridePrices(targetType, [attached]);

    return withPrices ?? attached;
  }

  /** Removes the explicit prices of override rows whose owner (plan, addon, service type) was deleted. */
  async deleteOverridePrices(
    targetType: CatalogPriceTargetType,
    meters: ReadonlyArray<Pick<AttachedMeterResponseDto, 'attachmentId'>>,
  ): Promise<void> {
    for (const meter of meters) {
      await this.deletePrices(targetType, meter.attachmentId);
    }
  }

  /** Removes the explicit prices of a deleted catalog item or override row (no foreign key). */
  private async deletePrices(targetType: CatalogPriceTargetType, targetId: string | undefined): Promise<void> {
    if (this.catalogPrices && targetId) {
      await this.catalogPrices.deleteForTarget(targetType, targetId);

      const customerCloudTarget = CUSTOMER_CLOUD_CATALOG_TARGET[targetType];

      if (customerCloudTarget) {
        await this.catalogPrices.deleteForTarget(customerCloudTarget, targetId);
      }
    }
  }

  async ensureCatalogMeter(def: DeclaredMeterDefinition): Promise<MeterEntity> {
    assertDeclaredMeterCollectionInterval(def);

    const key = def.key.trim();
    const existing = await this.metersRepository.findByKey(key);

    if (existing) {
      return existing;
    }

    return await this.metersRepository.create({
      key,
      name: def.name.trim(),
      description: def.description?.trim() || null,
      unitLabel: def.unitLabel?.trim() || null,
      aggregator: def.aggregator,
      defaultUnitPriceNet: String(def.defaultUnitPriceNet),
      defaultIncludedUsage: String(def.defaultIncludedUsage ?? 0),
      isActive: true,
    });
  }

  async syncAddonModuleMeters(addon: AddonEntity): Promise<AttachedMeterResponseDto[]> {
    if (addon.implementationType !== 'module' || !addon.moduleKey?.trim()) {
      return await this.listAddonMeters(addon.id);
    }

    const module = this.addonModuleRegistry.get(addon.moduleKey.trim());
    const declared = module?.meters ?? [];
    const declaredKeys = new Set(declared.map((item) => item.key.trim()));
    const existing = await this.addonMetersRepository.findByAddonId(addon.id);

    for (const def of declared) {
      const meter = await this.ensureCatalogMeter(def);
      const link = existing.find((row) => row.meterId === meter.id);

      if (!link) {
        await this.addonMetersRepository.create({
          addonId: addon.id,
          meterId: meter.id,
          unitPriceNet: null,
          includedUsage: null,
          source: 'module',
          required: true,
        });
        this.billingNotificationPublisher.publish('addon.meter_attached', {
          addonId: addon.id,
          meterId: meter.id,
          unitPriceNet: null,
          includedUsage: null,
          source: 'module',
          required: true,
        });
      } else if (link.source !== 'module' || link.required !== true) {
        await this.addonMetersRepository.update(link.id, { source: 'module', required: true });
      }
    }

    for (const link of existing) {
      if (link.source !== 'module') {
        continue;
      }

      const key = link.meter?.key;

      if (!key || declaredKeys.has(key)) {
        continue;
      }

      await this.addonMetersRepository.deleteByAddonAndMeter(addon.id, link.meterId);
      await this.deletePrices(CatalogPriceTargetType.ADDON_METER, link.id);
      this.billingNotificationPublisher.publish('addon.meter_detached', {
        addonId: addon.id,
        meterId: link.meterId,
      });
    }

    return await this.listAddonMeters(addon.id);
  }

  async syncServiceTypeProviderMeters(serviceType: ServiceTypeEntity): Promise<AttachedMeterResponseDto[]> {
    const primaryProvider = resolveServiceTypeAllowedProviders(serviceType)[0] ?? serviceType.provider ?? undefined;
    const provider = primaryProvider ? this.providerRegistry.getProvider(primaryProvider) : undefined;
    const declared = provider?.meters ?? [];
    const declaredKeys = new Set(declared.map((item) => item.key.trim()));
    const existing = await this.serviceTypeMetersRepository.findByServiceTypeId(serviceType.id);

    for (const def of declared) {
      const meter = await this.ensureCatalogMeter(def);
      const link = existing.find((row) => row.meterId === meter.id);

      if (!link) {
        await this.serviceTypeMetersRepository.create({
          serviceTypeId: serviceType.id,
          meterId: meter.id,
          unitPriceNet: null,
          includedUsage: null,
          source: 'provider',
          required: true,
        });
        this.billingNotificationPublisher.publish('service_type.meter_attached', {
          serviceTypeId: serviceType.id,
          meterId: meter.id,
          unitPriceNet: null,
          includedUsage: null,
          source: 'provider',
          required: true,
        });
      } else if (link.source !== 'provider' || link.required !== true) {
        await this.serviceTypeMetersRepository.update(link.id, { source: 'provider', required: true });
      }
    }

    for (const link of existing) {
      if (link.source !== 'provider') {
        continue;
      }

      const key = link.meter?.key;

      if (!key || declaredKeys.has(key)) {
        continue;
      }

      await this.serviceTypeMetersRepository.deleteByServiceTypeAndMeter(serviceType.id, link.meterId);
      await this.deletePrices(CatalogPriceTargetType.SERVICE_TYPE_METER, link.id);
      this.billingNotificationPublisher.publish('service_type.meter_detached', {
        serviceTypeId: serviceType.id,
        meterId: link.meterId,
      });
    }

    return await this.listServiceTypeMeters(serviceType.id);
  }

  async createMeter(dto: CreateMeterDto): Promise<MeterEntity> {
    const key = dto.key.trim();
    const existing = await this.metersRepository.findByKey(key);

    if (existing) {
      throw new BadRequestException('A meter with this key already exists');
    }

    const row = await this.metersRepository.create({
      key,
      name: dto.name.trim(),
      description: dto.description?.trim() || null,
      unitLabel: dto.unitLabel?.trim() || null,
      aggregator: dto.aggregator,
      defaultUnitPriceNet: String(dto.defaultUnitPriceNet),
      defaultIncludedUsage: String(dto.defaultIncludedUsage ?? 0),
      isActive: dto.isActive ?? true,
    });

    this.billingNotificationPublisher.publish('meter.created', {
      meterId: row.id,
      key: row.key,
      name: row.name,
      aggregator: row.aggregator,
      defaultUnitPriceNet: Number(row.defaultUnitPriceNet),
      defaultIncludedUsage: Number(row.defaultIncludedUsage ?? 0),
    });
    this.billingSearchIndexService.scheduleUpsert('meters', mapMeterToSearchDocument(row));

    return row;
  }

  async updateMeter(id: string, dto: UpdateMeterDto): Promise<MeterEntity> {
    const patch: Partial<MeterEntity> = {};

    if (dto.name !== undefined) {
      patch.name = dto.name.trim();
    }

    if (dto.description !== undefined) {
      patch.description = dto.description?.trim() || null;
    }

    if (dto.unitLabel !== undefined) {
      patch.unitLabel = dto.unitLabel?.trim() || null;
    }

    if (dto.aggregator !== undefined) {
      patch.aggregator = dto.aggregator;
    }

    if (dto.defaultUnitPriceNet !== undefined) {
      patch.defaultUnitPriceNet = String(dto.defaultUnitPriceNet);
    }

    if (dto.defaultIncludedUsage !== undefined) {
      patch.defaultIncludedUsage = String(dto.defaultIncludedUsage);
    }

    if (dto.isActive !== undefined) {
      patch.isActive = dto.isActive;
    }

    const row = await this.metersRepository.update(id, patch);

    this.billingNotificationPublisher.publish('meter.updated', {
      meterId: row.id,
      key: row.key,
      name: row.name,
      aggregator: row.aggregator,
      isActive: row.isActive,
      defaultUnitPriceNet: Number(row.defaultUnitPriceNet),
      defaultIncludedUsage: Number(row.defaultIncludedUsage ?? 0),
    });
    this.billingSearchIndexService.scheduleUpsert('meters', mapMeterToSearchDocument(row));

    return row;
  }

  async deleteMeter(id: string): Promise<void> {
    const row = await this.metersRepository.findByIdOrThrow(id);
    const planLinks = await this.servicePlanMetersRepository.countByMeterId(id);
    const addonLinks = await this.addonMetersRepository.countByMeterId(id);
    const typeLinks = await this.serviceTypeMetersRepository.countByMeterId(id);
    const usageCount = await this.usageRecordsRepository.countByMeterId(id);

    if (planLinks > 0 || addonLinks > 0 || typeLinks > 0 || usageCount > 0) {
      throw new BadRequestException(
        'Meter cannot be deleted while attached to plans/addons/service types or referenced by usage records; deactivate it instead',
      );
    }

    await this.metersRepository.delete(id);
    await this.deletePrices(CatalogPriceTargetType.METER, id);

    this.billingNotificationPublisher.publish('meter.deleted', {
      meterId: row.id,
      key: row.key,
    });
    this.billingSearchIndexService.scheduleDelete('meters', id);
  }

  async listPlanMeters(servicePlanId: string): Promise<AttachedMeterResponseDto[]> {
    const links = await this.servicePlanMetersRepository.findByPlanId(servicePlanId);

    return await this.withOverridePrices(
      CatalogPriceTargetType.SERVICE_PLAN_METER,
      links.filter((link) => link.meter).map((link) => this.mapAttachedMeter(link, link.meter!)),
    );
  }

  async listEffectivePlanMeters(
    servicePlanId: string,
    serviceTypeId?: string | null,
  ): Promise<AttachedMeterResponseDto[]> {
    const planMeters = await this.listPlanMeters(servicePlanId);
    const byMeterId = new Map(planMeters.map((item) => [item.meterId, item]));

    if (serviceTypeId) {
      const typeMeters = await this.listServiceTypeMeters(serviceTypeId);

      for (const meter of typeMeters) {
        if (byMeterId.has(meter.meterId)) {
          continue;
        }

        byMeterId.set(meter.meterId, { ...meter, inherited: true });
      }
    }

    return Array.from(byMeterId.values());
  }

  async attachPlanMeter(
    servicePlanId: string,
    meterId: string,
    unitPriceNet?: number | null,
    includedUsage?: number | null,
    prices?: CatalogPriceInputDto[] | null,
  ): Promise<AttachedMeterResponseDto> {
    this.validateOverridePrices(
      CatalogPriceTargetType.SERVICE_PLAN_METER,
      prices,
      unitPriceNet !== null && unitPriceNet !== undefined,
    );

    const meter = await this.metersRepository.findByIdOrThrow(meterId);

    if (!meter.isActive) {
      throw new BadRequestException('Cannot attach an inactive meter');
    }

    const existing = await this.servicePlanMetersRepository.findByPlanAndMeter(servicePlanId, meterId);

    if (existing) {
      throw new BadRequestException('Meter is already attached to this plan');
    }

    const link = await this.servicePlanMetersRepository.create({
      servicePlanId,
      meterId,
      unitPriceNet: toNullableNumericColumn(unitPriceNet),
      includedUsage: toNullableNumericColumn(includedUsage),
      source: 'manual',
      required: false,
    });

    this.billingNotificationPublisher.publish('service_plan.meter_attached', {
      servicePlanId,
      meterId,
      unitPriceNet: unitPriceNet ?? null,
      includedUsage: includedUsage ?? null,
    });

    return await this.saveOverridePrices(
      CatalogPriceTargetType.SERVICE_PLAN_METER,
      this.mapAttachedMeter(link, meter),
      prices,
    );
  }

  async updatePlanMeter(
    servicePlanId: string,
    meterId: string,
    unitPriceNet?: number | null,
    includedUsage?: number | null,
    prices?: CatalogPriceInputDto[] | null,
  ): Promise<AttachedMeterResponseDto> {
    const link = await this.servicePlanMetersRepository.findByPlanAndMeterOrThrow(servicePlanId, meterId);

    this.validateOverridePrices(
      CatalogPriceTargetType.SERVICE_PLAN_METER,
      prices,
      unitPriceNet !== undefined
        ? unitPriceNet !== null
        : link.unitPriceNet !== null && link.unitPriceNet !== undefined,
    );
    const meter = link.meter ?? (await this.metersRepository.findByIdOrThrow(meterId));
    const updated = await this.servicePlanMetersRepository.update(link.id, {
      unitPriceNet: patchNullableNumericColumn(unitPriceNet, link.unitPriceNet),
      includedUsage: patchNullableNumericColumn(includedUsage, link.includedUsage),
    });

    this.billingNotificationPublisher.publish('service_plan.meter_updated', {
      servicePlanId,
      meterId,
      unitPriceNet:
        unitPriceNet !== undefined
          ? (unitPriceNet ?? null)
          : link.unitPriceNet != null
            ? Number(link.unitPriceNet)
            : null,
      includedUsage:
        includedUsage !== undefined
          ? (includedUsage ?? null)
          : link.includedUsage != null
            ? Number(link.includedUsage)
            : null,
    });

    return await this.saveOverridePrices(
      CatalogPriceTargetType.SERVICE_PLAN_METER,
      this.mapAttachedMeter(updated, meter),
      prices,
    );
  }

  async detachPlanMeter(servicePlanId: string, meterId: string): Promise<void> {
    const link = await this.servicePlanMetersRepository.findByPlanAndMeterOrThrow(servicePlanId, meterId);

    if (link.required === true) {
      throw new BadRequestException('Required meters cannot be detached');
    }

    await this.servicePlanMetersRepository.deleteByPlanAndMeter(servicePlanId, meterId);

    await this.deletePrices(CatalogPriceTargetType.SERVICE_PLAN_METER, link.id);
    this.billingNotificationPublisher.publish('service_plan.meter_detached', {
      servicePlanId,
      meterId,
    });
  }

  async listAddonMeters(addonId: string): Promise<AttachedMeterResponseDto[]> {
    const links = await this.addonMetersRepository.findByAddonId(addonId);

    return await this.withOverridePrices(
      CatalogPriceTargetType.ADDON_METER,
      links.filter((link) => link.meter).map((link) => this.mapAttachedMeter(link, link.meter!)),
    );
  }

  async attachAddonMeter(
    addonId: string,
    meterId: string,
    unitPriceNet?: number | null,
    includedUsage?: number | null,
    prices?: CatalogPriceInputDto[] | null,
  ): Promise<AttachedMeterResponseDto> {
    this.validateOverridePrices(
      CatalogPriceTargetType.ADDON_METER,
      prices,
      unitPriceNet !== null && unitPriceNet !== undefined,
    );

    const meter = await this.metersRepository.findByIdOrThrow(meterId);

    if (!meter.isActive) {
      throw new BadRequestException('Cannot attach an inactive meter');
    }

    const existing = await this.addonMetersRepository.findByAddonAndMeter(addonId, meterId);

    if (existing) {
      throw new BadRequestException('Meter is already attached to this addon');
    }

    const link = await this.addonMetersRepository.create({
      addonId,
      meterId,
      unitPriceNet: toNullableNumericColumn(unitPriceNet),
      includedUsage: toNullableNumericColumn(includedUsage),
      source: 'manual',
      required: false,
    });

    this.billingNotificationPublisher.publish('addon.meter_attached', {
      addonId,
      meterId,
      unitPriceNet: unitPriceNet ?? null,
      includedUsage: includedUsage ?? null,
    });

    return await this.saveOverridePrices(
      CatalogPriceTargetType.ADDON_METER,
      this.mapAttachedMeter(link, meter),
      prices,
    );
  }

  async updateAddonMeter(
    addonId: string,
    meterId: string,
    unitPriceNet?: number | null,
    includedUsage?: number | null,
    prices?: CatalogPriceInputDto[] | null,
  ): Promise<AttachedMeterResponseDto> {
    const link = await this.addonMetersRepository.findByAddonAndMeterOrThrow(addonId, meterId);

    this.validateOverridePrices(
      CatalogPriceTargetType.ADDON_METER,
      prices,
      unitPriceNet !== undefined
        ? unitPriceNet !== null
        : link.unitPriceNet !== null && link.unitPriceNet !== undefined,
    );
    const meter = link.meter ?? (await this.metersRepository.findByIdOrThrow(meterId));
    const updated = await this.addonMetersRepository.update(link.id, {
      unitPriceNet: patchNullableNumericColumn(unitPriceNet, link.unitPriceNet),
      includedUsage: patchNullableNumericColumn(includedUsage, link.includedUsage),
    });

    this.billingNotificationPublisher.publish('addon.meter_updated', {
      addonId,
      meterId,
      unitPriceNet:
        unitPriceNet !== undefined
          ? (unitPriceNet ?? null)
          : link.unitPriceNet != null
            ? Number(link.unitPriceNet)
            : null,
      includedUsage:
        includedUsage !== undefined
          ? (includedUsage ?? null)
          : link.includedUsage != null
            ? Number(link.includedUsage)
            : null,
    });

    return await this.saveOverridePrices(
      CatalogPriceTargetType.ADDON_METER,
      this.mapAttachedMeter(updated, meter),
      prices,
    );
  }

  async detachAddonMeter(addonId: string, meterId: string): Promise<void> {
    const link = await this.addonMetersRepository.findByAddonAndMeterOrThrow(addonId, meterId);

    if (link.required === true) {
      throw new BadRequestException('Required meters cannot be detached');
    }

    await this.addonMetersRepository.deleteByAddonAndMeter(addonId, meterId);

    await this.deletePrices(CatalogPriceTargetType.ADDON_METER, link.id);
    this.billingNotificationPublisher.publish('addon.meter_detached', {
      addonId,
      meterId,
    });
  }

  async listServiceTypeMeters(serviceTypeId: string): Promise<AttachedMeterResponseDto[]> {
    const links = await this.serviceTypeMetersRepository.findByServiceTypeId(serviceTypeId);

    return await this.withOverridePrices(
      CatalogPriceTargetType.SERVICE_TYPE_METER,
      links.filter((link) => link.meter).map((link) => this.mapAttachedMeter(link, link.meter!)),
    );
  }

  async attachServiceTypeMeter(
    serviceTypeId: string,
    meterId: string,
    unitPriceNet?: number | null,
    includedUsage?: number | null,
    prices?: CatalogPriceInputDto[] | null,
  ): Promise<AttachedMeterResponseDto> {
    this.validateOverridePrices(
      CatalogPriceTargetType.SERVICE_TYPE_METER,
      prices,
      unitPriceNet !== null && unitPriceNet !== undefined,
    );

    const meter = await this.metersRepository.findByIdOrThrow(meterId);

    if (!meter.isActive) {
      throw new BadRequestException('Cannot attach an inactive meter');
    }

    const existing = await this.serviceTypeMetersRepository.findByServiceTypeAndMeter(serviceTypeId, meterId);

    if (existing) {
      throw new BadRequestException('Meter is already attached to this service type');
    }

    const link = await this.serviceTypeMetersRepository.create({
      serviceTypeId,
      meterId,
      unitPriceNet: toNullableNumericColumn(unitPriceNet),
      includedUsage: toNullableNumericColumn(includedUsage),
      source: 'manual' satisfies MeterAttachmentSource,
      required: false,
    });

    this.billingNotificationPublisher.publish('service_type.meter_attached', {
      serviceTypeId,
      meterId,
      unitPriceNet: unitPriceNet ?? null,
      includedUsage: includedUsage ?? null,
    });

    return await this.saveOverridePrices(
      CatalogPriceTargetType.SERVICE_TYPE_METER,
      this.mapAttachedMeter(link, meter),
      prices,
    );
  }

  async updateServiceTypeMeter(
    serviceTypeId: string,
    meterId: string,
    unitPriceNet?: number | null,
    includedUsage?: number | null,
    prices?: CatalogPriceInputDto[] | null,
  ): Promise<AttachedMeterResponseDto> {
    const link = await this.serviceTypeMetersRepository.findByServiceTypeAndMeterOrThrow(serviceTypeId, meterId);

    this.validateOverridePrices(
      CatalogPriceTargetType.SERVICE_TYPE_METER,
      prices,
      unitPriceNet !== undefined
        ? unitPriceNet !== null
        : link.unitPriceNet !== null && link.unitPriceNet !== undefined,
    );
    const meter = link.meter ?? (await this.metersRepository.findByIdOrThrow(meterId));
    const updated = await this.serviceTypeMetersRepository.update(link.id, {
      unitPriceNet: patchNullableNumericColumn(unitPriceNet, link.unitPriceNet),
      includedUsage: patchNullableNumericColumn(includedUsage, link.includedUsage),
    });

    this.billingNotificationPublisher.publish('service_type.meter_updated', {
      serviceTypeId,
      meterId,
      unitPriceNet:
        unitPriceNet !== undefined
          ? (unitPriceNet ?? null)
          : link.unitPriceNet != null
            ? Number(link.unitPriceNet)
            : null,
      includedUsage:
        includedUsage !== undefined
          ? (includedUsage ?? null)
          : link.includedUsage != null
            ? Number(link.includedUsage)
            : null,
    });

    return await this.saveOverridePrices(
      CatalogPriceTargetType.SERVICE_TYPE_METER,
      this.mapAttachedMeter(updated, meter),
      prices,
    );
  }

  async detachServiceTypeMeter(serviceTypeId: string, meterId: string): Promise<void> {
    const link = await this.serviceTypeMetersRepository.findByServiceTypeAndMeterOrThrow(serviceTypeId, meterId);

    if (link.required === true) {
      throw new BadRequestException('Required meters cannot be detached');
    }

    await this.serviceTypeMetersRepository.deleteByServiceTypeAndMeter(serviceTypeId, meterId);

    await this.deletePrices(CatalogPriceTargetType.SERVICE_TYPE_METER, link.id);
    this.billingNotificationPublisher.publish('service_type.meter_detached', {
      serviceTypeId,
      meterId,
    });
  }

  async isPlanMeterAttached(
    planId: string,
    serviceTypeId: string | null | undefined,
    meterId: string,
  ): Promise<boolean> {
    const planLink = await this.servicePlanMetersRepository.findByPlanAndMeter(planId, meterId);

    if (planLink) {
      return true;
    }

    if (!serviceTypeId) {
      return false;
    }

    const typeLink = await this.serviceTypeMetersRepository.findByServiceTypeAndMeter(serviceTypeId, meterId);

    return typeLink != null;
  }
}
