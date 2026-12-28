import { BadRequestException, Injectable } from '@nestjs/common';

import { CreateAddonDto } from '../dto/create-addon.dto';
import { ScriptOrderFieldDto } from '../dto/script-response.dto';
import { UpdateAddonDto } from '../dto/update-addon.dto';
import { AddonEntity, AddonImplementationType } from '../entities/addon.entity';
import { BillingIntervalType } from '../entities/service-plan.entity';
import { AddonsRepository } from '../repositories/addons.repository';
import { ServicePlansRepository } from '../repositories/service-plans.repository';
import { ServiceTypesRepository } from '../repositories/service-types.repository';
import { SubscriptionAddonsRepository } from '../repositories/subscription-addons.repository';
import { normalizeDeclaredChildAddons } from '../utils/addon-children.utils';
import { partitionAddonsByProviderCompatibility } from '../utils/addon-compatibility.utils';
import {
  getAddonOrderFields,
  mergeAddonDefaultValues,
  parseAddonConfigFields,
  sanitizeAddonConfigFields,
  type SanitizedAddonConfigResult,
} from '../utils/addon-config.utils';
import { assertNonNegativeAddonPrice } from '../utils/addon-pricing.util';
import { normalizeRequiredModuleKeys } from '../utils/addon-runtime-guard.utils';
import { parsePlanMandatoryAddonIds, planReferencesAddonId } from '../utils/plan-addons.utils';
import { resolveEffectiveProvider, resolveServiceTypeAllowedProviders } from '../utils/provider-selection.utils';

import { AddonModuleRegistryService } from './addon-module-registry.service';
import { ProviderRegistryService } from './provider-registry.service';

const SERVICE_PLAN_REFERENCE_BATCH_SIZE = 100;

export interface OrderAddonSelectionResolution {
  compatible: AddonEntity[];
  incompatible: AddonEntity[];
}

@Injectable()
export class AddonService {
  constructor(
    private readonly addonsRepository: AddonsRepository,
    private readonly servicePlansRepository: ServicePlansRepository,
    private readonly serviceTypesRepository: ServiceTypesRepository,
    private readonly providerRegistry: ProviderRegistryService,
    private readonly addonModuleRegistry: AddonModuleRegistryService,
    private readonly subscriptionAddonsRepository: SubscriptionAddonsRepository,
  ) {}

  validateCreatePayload(dto: CreateAddonDto): void {
    this.validateImplementationPayload(dto.implementationType, dto.moduleKey, dto.scriptTemplate);
    this.validatePricing(dto.basePrice, dto.priceIntervalType, dto.priceIntervalValue);
    this.validateCompatibleProviders(dto.compatibleProviders);
  }

  listRegisteredModules(): Array<{
    key: string;
    displayName: string;
    childAddons: Array<{ addonKey: string; mandatory: boolean }>;
    /** Modules the module requires on the same service (`BillingAddonModule.requiredModules`). */
    requiredModules: Array<{ moduleKey: string }>;
    /** Modules the module integrates with when present (`BillingAddonModule.optionalModules`). */
    optionalModules: Array<{ moduleKey: string }>;
    meters: Array<{
      key: string;
      name: string;
      description?: string;
      unitLabel?: string;
      aggregator: string;
      defaultUnitPriceNet: number;
      defaultIncludedUsage: number;
    }>;
  }> {
    return this.addonModuleRegistry.list().map((module) => ({
      key: module.key,
      displayName: module.displayName,
      childAddons: normalizeDeclaredChildAddons(module.childAddons).map((entry) => ({
        addonKey: entry.addonKey,
        mandatory: entry.mandatory === true,
      })),
      requiredModules: normalizeRequiredModuleKeys(module.requiredModules, module.key).map((moduleKey) => ({
        moduleKey,
      })),
      optionalModules: normalizeRequiredModuleKeys(module.optionalModules, module.key)
        .filter((moduleKey) => !normalizeRequiredModuleKeys(module.requiredModules, module.key).includes(moduleKey))
        .map((moduleKey) => ({ moduleKey })),
      meters: (module.meters ?? []).map((meter) => ({
        key: meter.key,
        name: meter.name,
        description: meter.description,
        unitLabel: meter.unitLabel,
        aggregator: meter.aggregator,
        defaultUnitPriceNet: meter.defaultUnitPriceNet,
        defaultIncludedUsage: meter.defaultIncludedUsage ?? 0,
      })),
    }));
  }

  /**
   * Integrated (first-party) catalog add-ons stay active and keep their identity: deactivating them or changing the
   * implementation type or module key is rejected; every other field stays configurable.
   */
  assertIntegratedAddonUpdate(existing: AddonEntity, dto: UpdateAddonDto): void {
    if (!existing.isIntegrated) {
      return;
    }

    if (dto.isActive === false) {
      throw new BadRequestException('Integrated add-ons cannot be deactivated');
    }

    if (dto.implementationType !== undefined && dto.implementationType !== existing.implementationType) {
      throw new BadRequestException('The implementation type of an integrated add-on cannot be changed');
    }

    if (dto.moduleKey !== undefined && (dto.moduleKey?.trim() || null) !== existing.moduleKey) {
      throw new BadRequestException('The module key of an integrated add-on cannot be changed');
    }
  }

  validateUpdatePayload(
    existing: AddonEntity,
    dto: UpdateAddonDto,
  ): {
    implementationType: AddonImplementationType;
    moduleKey?: string | null;
    scriptTemplate?: string | null;
  } {
    const implementationType = dto.implementationType ?? existing.implementationType;
    const moduleKey = dto.moduleKey !== undefined ? dto.moduleKey : existing.moduleKey;
    const scriptTemplate = dto.scriptTemplate !== undefined ? dto.scriptTemplate : existing.scriptTemplate;

    this.validateImplementationPayload(implementationType, moduleKey ?? undefined, scriptTemplate ?? undefined);

    if (dto.basePrice !== undefined || dto.priceIntervalType !== undefined || dto.priceIntervalValue !== undefined) {
      const basePrice = dto.basePrice !== undefined ? dto.basePrice : existing.basePrice;
      const priceIntervalType =
        dto.priceIntervalType !== undefined ? dto.priceIntervalType : existing.priceIntervalType;
      const priceIntervalValue =
        dto.priceIntervalValue !== undefined ? dto.priceIntervalValue : existing.priceIntervalValue;

      this.validatePricing(basePrice ?? undefined, priceIntervalType ?? undefined, priceIntervalValue ?? undefined);
    }

    if (dto.compatibleProviders !== undefined) {
      this.validateCompatibleProviders(dto.compatibleProviders);
    }

    return { implementationType, moduleKey, scriptTemplate };
  }

  /**
   * Normalize configSchema + encrypted defaults for create/update.
   * Module addons take field definitions from the registered module; script addons from admin input.
   */
  resolveConfigForWrite(params: {
    implementationType: AddonImplementationType;
    moduleKey?: string | null;
    configSchema?: Record<string, unknown>;
    defaultValues?: Record<string, string>;
    existing?: AddonEntity;
  }): SanitizedAddonConfigResult {
    const { implementationType, moduleKey, configSchema, defaultValues, existing } = params;
    let fieldDefs = parseAddonConfigFields(configSchema);

    if (implementationType === 'module') {
      const key = moduleKey?.trim();

      if (!key) {
        throw new BadRequestException('Module key is required for module addons');
      }

      const module = this.addonModuleRegistry.get(key);

      if (!module) {
        throw new BadRequestException(`Addon module "${key}" is not registered`);
      }

      fieldDefs = module.configFields ?? [];
    } else if (configSchema === undefined && existing) {
      fieldDefs = parseAddonConfigFields(existing.configSchema);
    }

    const allowedKeys = new Set(
      sanitizeAddonConfigFields(fieldDefs, {}).configSchema.environmentVariables.map((f) => f.key),
    );
    const mergedDefaults =
      defaultValues !== undefined
        ? mergeAddonDefaultValues(existing?.configDefaultValues, defaultValues, allowedKeys)
        : existing?.configDefaultValues;

    return sanitizeAddonConfigFields(fieldDefs, mergedDefaults);
  }

  getOrderFieldsForAddon(addon: AddonEntity): ScriptOrderFieldDto[] {
    return getAddonOrderFields(parseAddonConfigFields(addon.configSchema) as never, addon.configDefaultValues);
  }

  providerSupportsAddons(providerId: string | null | undefined): boolean {
    const trimmed = providerId?.trim();

    if (!trimmed) {
      return false;
    }

    const detail = this.providerRegistry.getProviders().find((p) => p.id === trimmed);

    return detail?.supportsAddons === true;
  }

  async assertAllowedAddonIdsForPlan(
    serviceTypeId: string,
    allowedAddonIds: string[],
    mandatoryAddonIds: string[] = [],
  ): Promise<void> {
    if (allowedAddonIds.length === 0 && mandatoryAddonIds.length === 0) {
      return;
    }

    const serviceType = await this.serviceTypesRepository.findByIdOrThrow(serviceTypeId);
    const primaryProvider = resolveServiceTypeAllowedProviders(serviceType)[0] ?? serviceType.provider ?? null;

    if (!this.providerSupportsAddons(primaryProvider)) {
      throw new BadRequestException(
        `Provider "${primaryProvider ?? 'none'}" does not support addons; remove allowedAddonIds from the plan`,
      );
    }

    const allowedSet = new Set(allowedAddonIds);

    for (const mandatoryId of mandatoryAddonIds) {
      if (!allowedSet.has(mandatoryId)) {
        throw new BadRequestException('mandatoryAddonIds must be a subset of allowedAddonIds');
      }
    }

    const addons = await this.addonsRepository.findByIds(allowedAddonIds);

    if (addons.length !== allowedAddonIds.length) {
      throw new BadRequestException('One or more selected addons were not found');
    }

    for (const addon of addons) {
      if (!addon.isActive) {
        throw new BadRequestException(`Addon "${addon.key}" is not active`);
      }

      if (
        primaryProvider &&
        addon.compatibleProviders.length > 0 &&
        !addon.compatibleProviders.includes(primaryProvider)
      ) {
        throw new BadRequestException(`Addon "${addon.key}" is not compatible with provider "${primaryProvider}"`);
      }
    }
  }

  assertMandatoryAddonIdsSubset(providerConfigDefaults: Record<string, unknown> | undefined): void {
    const allowed = new Set((providerConfigDefaults?.['allowedAddonIds'] as string[] | undefined) ?? []);
    const mandatory = parsePlanMandatoryAddonIds(providerConfigDefaults);

    for (const id of mandatory) {
      if (!allowed.has(id)) {
        throw new BadRequestException('mandatoryAddonIds must be a subset of allowedAddonIds');
      }
    }
  }

  async resolveOrderAddonSelection(
    serviceTypeId: string,
    planAllowedAddonIds: string[],
    requestedAddonIds: string[],
    requestedConfig?: Record<string, unknown>,
    plan?: {
      allowCustomerProviderSelection?: boolean | null;
      allowedProviders?: string[] | null;
    },
  ): Promise<OrderAddonSelectionResolution> {
    if (requestedAddonIds.length === 0) {
      return { compatible: [], incompatible: [] };
    }

    const addons = await this.loadValidatedOrderAddons(
      serviceTypeId,
      planAllowedAddonIds,
      requestedAddonIds,
      requestedConfig,
      plan,
    );
    const providerToCheck = await this.resolveOrderAddonProvider(serviceTypeId, requestedConfig, plan);
    // Keep the requested order (parents before their child addons) for provisioning scripts and invoice lines.
    const position = new Map(requestedAddonIds.map((id, index) => [id, index]));
    const ordered = [...addons].sort(
      (a, b) => (position.get(a.id) ?? Number.MAX_SAFE_INTEGER) - (position.get(b.id) ?? Number.MAX_SAFE_INTEGER),
    );
    const { compatible, incompatible } = partitionAddonsByProviderCompatibility(ordered, providerToCheck);

    return { compatible, incompatible };
  }

  /** Whether the order's effective provider supports addons at all (child addons are skipped otherwise). */
  async orderProviderSupportsAddons(
    serviceTypeId: string,
    requestedConfig?: Record<string, unknown>,
    plan?: {
      allowCustomerProviderSelection?: boolean | null;
      allowedProviders?: string[] | null;
    },
  ): Promise<boolean> {
    return this.providerSupportsAddons(await this.resolveOrderAddonProvider(serviceTypeId, requestedConfig, plan));
  }

  async assertAddonIdsForOrder(
    serviceTypeId: string,
    planAllowedAddonIds: string[],
    requestedAddonIds: string[],
    requestedConfig?: Record<string, unknown>,
    plan?: {
      allowCustomerProviderSelection?: boolean | null;
      allowedProviders?: string[] | null;
    },
  ): Promise<AddonEntity[]> {
    const { compatible, incompatible } = await this.resolveOrderAddonSelection(
      serviceTypeId,
      planAllowedAddonIds,
      requestedAddonIds,
      requestedConfig,
      plan,
    );

    if (incompatible.length > 0) {
      const providerToCheck = await this.resolveOrderAddonProvider(serviceTypeId, requestedConfig, plan);

      throw new BadRequestException(
        `Addon "${incompatible[0].key}" is not compatible with provider "${providerToCheck ?? 'none'}"`,
      );
    }

    return compatible;
  }

  private async resolveOrderAddonProvider(
    serviceTypeId: string,
    requestedConfig?: Record<string, unknown>,
    plan?: {
      allowCustomerProviderSelection?: boolean | null;
      allowedProviders?: string[] | null;
    },
  ): Promise<string | null> {
    const serviceType = await this.serviceTypesRepository.findByIdOrThrow(serviceTypeId);

    return (
      resolveEffectiveProvider(serviceType, plan ?? {}, requestedConfig) ??
      resolveServiceTypeAllowedProviders(serviceType)[0] ??
      null
    );
  }

  private async loadValidatedOrderAddons(
    serviceTypeId: string,
    planAllowedAddonIds: string[],
    requestedAddonIds: string[],
    requestedConfig?: Record<string, unknown>,
    plan?: {
      allowCustomerProviderSelection?: boolean | null;
      allowedProviders?: string[] | null;
    },
  ): Promise<AddonEntity[]> {
    const providerToCheck = await this.resolveOrderAddonProvider(serviceTypeId, requestedConfig, plan);

    if (!this.providerSupportsAddons(providerToCheck)) {
      throw new BadRequestException(`Provider "${providerToCheck ?? 'none'}" does not support addons`);
    }

    const allowed = new Set(planAllowedAddonIds);

    for (const id of requestedAddonIds) {
      if (!allowed.has(id)) {
        throw new BadRequestException(`Addon ${id} is not available on this plan`);
      }
    }

    const addons = await this.addonsRepository.findByIds(requestedAddonIds);

    if (addons.length !== requestedAddonIds.length) {
      throw new BadRequestException('One or more selected addons were not found');
    }

    for (const addon of addons) {
      if (!addon.isActive) {
        throw new BadRequestException(`Addon "${addon.key}" is not active`);
      }
    }

    return addons;
  }

  async assertNotReferencedByActivePlans(addonId: string): Promise<void> {
    const referencing: string[] = [];
    let offset = 0;

    while (true) {
      const plans = await this.servicePlansRepository.findAll(SERVICE_PLAN_REFERENCE_BATCH_SIZE, offset);
      const batchMatches = plans.filter(
        (plan) => plan.isActive && planReferencesAddonId(plan.providerConfigDefaults, addonId),
      );

      referencing.push(...batchMatches.map((plan) => plan.id));

      if (plans.length < SERVICE_PLAN_REFERENCE_BATCH_SIZE) {
        break;
      }

      offset += SERVICE_PLAN_REFERENCE_BATCH_SIZE;
    }

    if (referencing.length > 0) {
      throw new BadRequestException(
        `Addon is referenced by active plan(s): ${referencing.slice(0, 5).join(', ')}${
          referencing.length > 5 ? '…' : ''
        }`,
      );
    }
  }

  async assertNotReferencedBySubscriptions(addonId: string): Promise<void> {
    const count = await this.subscriptionAddonsRepository.countByAddonId(addonId);

    if (count > 0) {
      throw new BadRequestException(`Addon is referenced by ${count} subscription addon row(s) and cannot be deleted`);
    }
  }

  async assertCanDelete(addonId: string): Promise<void> {
    const addon = await this.addonsRepository.findById(addonId);

    if (addon?.isIntegrated) {
      throw new BadRequestException('Integrated add-ons cannot be deleted');
    }

    await this.assertNotReferencedByActivePlans(addonId);
    await this.assertNotReferencedBySubscriptions(addonId);
  }

  private validateImplementationPayload(
    implementationType: AddonImplementationType,
    moduleKey?: string | null,
    scriptTemplate?: string | null,
  ): void {
    if (implementationType === 'module') {
      const key = moduleKey?.trim();

      if (!key) {
        throw new BadRequestException('Module key is required for module addons');
      }

      if (!this.addonModuleRegistry.has(key)) {
        throw new BadRequestException(`Addon module "${key}" is not registered`);
      }
    }

    if (implementationType === 'script') {
      if (!scriptTemplate?.trim()) {
        throw new BadRequestException('Script template is required for script addons');
      }
    }
  }

  private validatePricing(
    basePrice?: string | null,
    priceIntervalType?: BillingIntervalType | null,
    priceIntervalValue?: number | null,
  ): void {
    try {
      assertNonNegativeAddonPrice(basePrice);
    } catch {
      throw new BadRequestException('Addon base price must be a non-negative number');
    }

    if (basePrice === undefined || basePrice === null || basePrice === '') {
      return;
    }

    const parsed = Number(basePrice);

    if (parsed > 0) {
      if (!priceIntervalType) {
        throw new BadRequestException('Price interval type is required when base price is set');
      }

      if (!priceIntervalValue || priceIntervalValue < 1) {
        throw new BadRequestException('Price interval value must be at least 1 when base price is set');
      }
    }
  }

  private validateCompatibleProviders(providers?: string[]): void {
    if (!providers || providers.length === 0) {
      return;
    }

    for (const provider of providers) {
      if (!provider.trim()) {
        throw new BadRequestException('Compatible provider ids must be non-empty strings');
      }
    }
  }
}
