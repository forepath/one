import { normalizeDiskSizeGb } from '@forepath/shared/backend/util-cloud-providers';
import { BadRequestException, Injectable, Logger } from '@nestjs/common';

import type { ServerTypeDto } from '../dto/server-type.dto';
import type { ServicePlanPriceVariantEntity } from '../entities/service-plan-price-variant.entity';
import type { ServicePlanEntity } from '../entities/service-plan.entity';
import type { ServiceTypeEntity } from '../entities/service-type.entity';
import {
  ServicePlanPriceVariantsRepository,
  type ServicePlanPriceVariantInput,
} from '../repositories/service-plan-price-variants.repository';
import { isRegionOfProvider } from '../utils/provider-defaults.utils';
import { normalizeStoredProviderDefaults } from '../utils/provider-env-defaults.utils';
import { resolveDefaultGeographyForProvider, resolveProvisioningRegion } from '../utils/provider-location.utils';
import { resolvePlanAllowedProviders, resolveServiceTypeAllowedProviders } from '../utils/provider-selection.utils';
import {
  allowsAnyServerType,
  isServerTypeSelectable,
  normalizeAllowedServerTypes,
  resolveDefaultServerTypeForProvider,
} from '../utils/provider-server-type.utils';
import {
  isUsablePrice,
  resolveLowestServerTypePriceMonthly,
  resolveServerTypePriceMonthly,
} from '../utils/server-type-billing.utils';

import { ProviderLocationsService } from './provider-locations.service';
import type { ServerTypeCatalogOptions } from './provider-module-registry.service';
import { ProviderServerTypesService } from './provider-server-types.service';

/**
 * Provider catalogs in another currency (e.g. DigitalOcean in USD) are converted into EUR at today's rate, so their EUR
 * price moves with the exchange rate every day. Changes below this relative threshold are ignored, so subscriptions
 * are not migrated (and customers not notified) for daily FX noise.
 */
export const FX_CONVERTED_PRICE_RECALC_TOLERANCE = 0.02;

/** Plan setting with the system disk size (providers that bill the disk separately). */
export const DISK_SIZE_CONFIG_KEY = 'diskSizeGb';

export interface PlanPriceKey {
  providerId: string;
  region: string;
  serverType: string;
}

export interface PlanPriceSelection {
  plan: ServicePlanEntity;
  provider: string | null | undefined;
  serverType: string | null | undefined;
  /** Empty: the plan's default region of the provider. */
  region?: string | null;
  /** Catalog credentials: the service type's, or the customer's own cloud account. */
  providerDefaults?: Record<string, string>;
  /** Disk of an existing server; missing: the plan's disk size. */
  diskSizeGb?: unknown;
}

export interface PlanPriceRunVariant extends PlanPriceKey {
  previous: number | null;
  next: number;
  isAvailable: boolean;
  /** Customers can order the combination (false: only existing subscriptions use it). */
  isOrderable: boolean;
}

export interface PlanPriceRun {
  /** Price of the plan's default selection; null when the provider lists none. */
  defaultBase: number | null;
  /** Provider of the default selection. */
  defaultProvider: string | null;
  variants: PlanPriceRunVariant[];
  /** Price of an existing server; null when neither the provider nor an earlier run knows one. */
  priceOf(key: PlanPriceKey, diskSizeGb?: unknown): Promise<number | null>;
}

/** The selected combination has no price: it cannot be ordered until the provider lists one. */
export class PlanSelectionNotPricedException extends BadRequestException {
  constructor(serverType: string, region: string) {
    super(`Server type ${serverType} is currently not available in ${region}`);
  }
}

const keyOf = (key: PlanPriceKey) => `${key.providerId}|${key.region}|${key.serverType}`;

/**
 * Infrastructure base prices of plans.
 *
 * - Plans with daily price recalculation (`autoRecalculatePriceDaily`): the price of the exact provider, region and
 *   server type, as stored by the last run. Combinations without a stored price (no run yet, just allowed) use the
 *   provider's current price until the next run.
 * - All other plans: the current catalog price when customers choose the server type (independent of the chosen
 *   region), else the plan's own base price.
 */
@Injectable()
export class PlanInfrastructurePriceService {
  private readonly logger = new Logger(PlanInfrastructurePriceService.name);

  constructor(
    private readonly variantsRepository: ServicePlanPriceVariantsRepository,
    private readonly providerServerTypesService: ProviderServerTypesService,
    private readonly providerLocationsService: ProviderLocationsService,
  ) {}

  /**
   * Monthly EUR base price of a selection, without margins. Null: the plan's own base price applies.
   *
   * @throws PlanSelectionNotPricedException when a dynamically priced selection has no price at all.
   */
  async monthlyBase(selection: PlanPriceSelection): Promise<number | null> {
    const { plan, providerDefaults } = selection;
    const provider = selection.provider?.trim();
    const serverType = selection.serverType?.trim();

    if (!provider || !serverType) {
      return null;
    }

    const dynamic = plan.autoRecalculatePriceDaily === true;

    if (!dynamic && plan.allowCustomerServerTypeSelection !== true) {
      return null;
    }

    if (!dynamic) {
      return await resolveServerTypePriceMonthly(
        this.providerServerTypesService,
        provider,
        serverType,
        providerDefaults,
        this.staticCatalogOptions(plan, provider),
      );
    }

    const defaultRegion = defaultRegionOf(plan, provider);
    const region = selection.region?.trim() || defaultRegion;
    const diskSizeGb = selection.diskSizeGb ?? plan.providerConfigDefaults?.[DISK_SIZE_CONFIG_KEY];

    // Invented regions must not reach the provider's API or price list.
    if (region !== defaultRegion && !isRegionOfProvider(provider, region)) {
      throw new PlanSelectionNotPricedException(serverType, region);
    }

    if (this.sameDisk(plan, provider, diskSizeGb)) {
      const stored = await this.variantsRepository.findOne(plan.id, { providerId: provider, region, serverType });

      if (stored) {
        return Number(stored.basePrice);
      }
    }

    // The plan's base price is the price of its default selection: good enough while the catalog cannot be read.
    const isDefault =
      provider === defaultProviderOf(plan) &&
      region === defaultRegion &&
      serverType === resolveDefaultServerTypeForProvider(plan.providerConfigDefaults, provider) &&
      Number(plan.basePrice) > 0;
    let price: number | null;

    try {
      price = await resolveServerTypePriceMonthly(
        this.providerServerTypesService,
        provider,
        serverType,
        providerDefaults,
        catalogOptions(region, diskSizeGb),
      );
    } catch (error) {
      if (isDefault) {
        return null;
      }

      throw error;
    }

    if (price == null && !isDefault) {
      throw new PlanSelectionNotPricedException(serverType, region);
    }

    return price;
  }

  /**
   * Plans that allow every server type: refuses a chosen type the provider does not list in the region, and (`priced`)
   * one without a price, which would otherwise be charged with the plan's own base price. Nothing to do for plans with
   * an allow-list and for the plan's default type.
   *
   * @throws PlanSelectionNotPricedException when the type is not offered.
   */
  async assertServerTypeOffered(selection: PlanPriceSelection & { priced: boolean }): Promise<void> {
    const { plan, providerDefaults, priced } = selection;
    const provider = selection.provider?.trim();
    const serverType = selection.serverType?.trim();

    if (
      !provider ||
      !serverType ||
      !allowsAnyServerType(plan) ||
      serverType === resolveDefaultServerTypeForProvider(plan.providerConfigDefaults, provider)
    ) {
      return;
    }

    const defaultRegion = defaultRegionOf(plan, provider);
    const region = selection.region?.trim() || defaultRegion;

    // Invented regions must not reach the provider's API or price list.
    if (region !== defaultRegion && !isRegionOfProvider(provider, region)) {
      throw new PlanSelectionNotPricedException(serverType, region);
    }

    const type = (await this.serverTypesForPlan(plan, provider, region, providerDefaults)).find(
      ({ id }) => id === serverType,
    );

    if (!type || (priced && priceOfType(type) === null)) {
      throw new PlanSelectionNotPricedException(serverType, region);
    }
  }

  /** Lowest monthly base price a customer can choose on the plan ("from" price); null when there is no choice. */
  async lowestBase(plan: ServicePlanEntity): Promise<number | null> {
    const serviceType = plan.serviceType ?? {};

    if (plan.autoRecalculatePriceDaily === true && offersChoice(plan)) {
      const allows = allowedVariantFilter(plan, serviceType);
      const prices = (await this.variantsRepository.findByPlanId(plan.id))
        .filter((row) => row.isAvailable && allows(row))
        .map((row) => Number(row.basePrice));

      if (prices.length > 0) {
        return prices.reduce((lowest, price) => Math.min(lowest, price));
      }
    }

    if (plan.allowCustomerServerTypeSelection !== true) {
      return null;
    }

    const provider = resolveServiceTypeAllowedProviders(serviceType)[0] ?? null;

    return await resolveLowestServerTypePriceMonthly(
      this.providerServerTypesService,
      provider,
      normalizeAllowedServerTypes(plan.allowedServerTypes),
      normalizeStoredProviderDefaults(plan.serviceType?.providerDefaults),
      provider ? this.staticCatalogOptions(plan, provider) : undefined,
    );
  }

  /** Server types a plan can use in a region, with the prices {@link monthlyBase} charges. */
  async serverTypesForPlan(
    plan: ServicePlanEntity,
    provider: string,
    region: string | undefined,
    providerDefaults?: Record<string, string>,
  ): Promise<ServerTypeDto[]> {
    const defaultRegion = defaultRegionOf(plan, provider);
    const chosenRegion = region?.trim() || defaultRegion;
    const diskSizeGb = plan.providerConfigDefaults?.[DISK_SIZE_CONFIG_KEY];

    if (plan.autoRecalculatePriceDaily === true) {
      const stored = new Map(
        (await this.variantsRepository.findByPlanId(plan.id))
          .filter((row) => row.providerId === provider && row.region === chosenRegion)
          .map((row) => [row.serverType, Number(row.basePrice)]),
      );
      const types = await this.providerServerTypesService.getServerTypes(
        provider,
        providerDefaults,
        catalogOptions(chosenRegion, diskSizeGb),
      );

      return types.map((type) => withBasePrice(type, stored.get(type.id)));
    }

    const options = this.staticCatalogOptions(plan, provider);

    if (!options) {
      return await this.providerServerTypesService.getServerTypes(provider, providerDefaults);
    }

    const priced = await this.providerServerTypesService.getServerTypes(provider, providerDefaults, options);

    if (chosenRegion === defaultRegion) {
      return priced;
    }

    // The region decides which types exist, the plan's default region what they cost.
    const prices = new Map(priced.map((type) => [type.id, type]));
    const offered = await this.providerServerTypesService.getServerTypes(
      provider,
      providerDefaults,
      catalogOptions(chosenRegion, diskSizeGb),
    );

    return offered.flatMap((type) => prices.get(type.id) ?? []);
  }

  async storedVariants(planId: string): Promise<ServicePlanPriceVariantEntity[]> {
    return await this.variantsRepository.findByPlanId(planId);
  }

  /**
   * Reads the current provider prices of every combination the plan allows plus the ones in use, and stores them when
   * `runDate` is given (without it: a dry run). A catalog that cannot be read keeps the stored prices.
   *
   * Plans that allow every server type would be thousands of combinations: all types are stored for the default region
   * of each provider, only the default type for the other regions. The rest uses the current price when it is ordered.
   */
  async run(plan: ServicePlanEntity, inUse: PlanPriceKey[], runDate?: string): Promise<PlanPriceRun> {
    const serviceType = plan.serviceType ?? {};
    const providerDefaults = normalizeStoredProviderDefaults(plan.serviceType?.providerDefaults);
    const planDisk = plan.providerConfigDefaults?.[DISK_SIZE_CONFIG_KEY];
    const stored = await this.variantsRepository.findByPlanId(plan.id);
    const storedByKey = new Map(stored.map((row) => [keyOf(row), row]));
    const catalogs = new Map<string, Promise<Map<string, ServerTypeDto> | null>>();
    const catalogOf = (provider: string, region: string, diskSizeGb: unknown) => {
      const key = `${provider}|${region}|${normalizeDisk(diskSizeGb) ?? ''}`;
      let catalog = catalogs.get(key);

      if (!catalog) {
        catalog = this.providerServerTypesService
          .getServerTypes(provider, providerDefaults, catalogOptions(region, diskSizeGb))
          .then((types) => new Map(types.map((type) => [type.id, type])))
          .catch((error: Error) => {
            this.logger.warn(`Keeping the ${provider} prices of plan ${plan.id} in ${region}: ${error.message}`);

            return null;
          });
        catalogs.set(key, catalog);
      }

      return catalog;
    };
    const defaultProvider = defaultProviderOf(plan);
    const selectableTypes =
      plan.allowCustomerServerTypeSelection === true ? normalizeAllowedServerTypes(plan.allowedServerTypes) : null;
    const anyType = allowsAnyServerType(plan);
    const isOrderable = allowedVariantFilter(plan, serviceType);
    const candidates = new Map<string, PlanPriceKey & { isOrderable: boolean }>();
    let defaultKey: PlanPriceKey | null = null;

    for (const providerId of effectiveProviders(plan, serviceType)) {
      const defaultRegion = defaultRegionOf(plan, providerId);
      const regions = new Set([defaultRegion]);

      if (plan.allowCustomerLocationSelection === true) {
        for (const location of await this.locationsOf(plan.id, providerId, providerDefaults)) {
          regions.add(location);
        }
      }

      const configured = resolveDefaultServerTypeForProvider(plan.providerConfigDefaults, providerId);

      for (const region of regions) {
        const catalog = await catalogOf(providerId, region, planDisk);
        const isDefaultRegion = providerId === defaultProvider && region === defaultRegion;
        const types =
          anyType && region === defaultRegion
            ? [
                ...(catalog?.keys() ?? []),
                ...stored
                  .filter((row) => row.providerId === providerId && row.region === region)
                  .map((row) => row.serverType),
              ]
            : ((anyType ? null : selectableTypes) ?? (configured ? [configured] : []));

        for (const serverType of new Set(types)) {
          const key = { providerId, region, serverType };

          // Allow-lists mix the types of all providers: only pairs the provider lists (or listed before) exist.
          if (catalog?.has(serverType) || storedByKey.has(keyOf(key))) {
            candidates.set(keyOf(key), { ...key, isOrderable: true });
          }
        }

        if (isDefaultRegion) {
          const fallback =
            configured ??
            (anyType ? [...(catalog?.keys() ?? [])] : selectableTypes)?.find((type) => catalog?.has(type));

          defaultKey = fallback ? { providerId, region, serverType: fallback } : null;
        }
      }
    }

    for (const key of inUse) {
      if (!candidates.has(keyOf(key))) {
        candidates.set(keyOf(key), { ...key, isOrderable: anyType && isOrderable(key) });
      }
    }

    const variants: PlanPriceRunVariant[] = [];
    const rows: ServicePlanPriceVariantInput[] = [];

    for (const candidate of candidates.values()) {
      const row = storedByKey.get(keyOf(candidate));
      const catalog = await catalogOf(candidate.providerId, candidate.region, planDisk);
      const type = catalog?.get(candidate.serverType);
      const live = priceOfType(type);
      const isDefault = defaultKey !== null && keyOf(defaultKey) === keyOf(candidate);
      const previous = row ? Number(row.basePrice) : isDefault ? positiveNumber(plan.basePrice) : null;

      if (live == null && !row) {
        continue;
      }

      const next = live == null ? Number(row!.basePrice) : this.steady(candidate.providerId, previous, live);
      const { providerId, region, serverType, isOrderable } = candidate;
      // Unreadable catalog or missing exchange rate: nothing is known about availability.
      const isAvailable = catalog && !type?.priceUnavailable ? live != null : (row?.isAvailable ?? true);

      variants.push({ providerId, region, serverType, previous, next, isAvailable, isOrderable });
      rows.push({
        providerId,
        region,
        serverType,
        basePrice: next.toFixed(4),
        providerPrice: live == null ? (row?.providerPrice ?? null) : (type?.providerPriceMonthly ?? live).toFixed(4),
        providerCurrency: live == null ? (row?.providerCurrency ?? null) : (type?.providerCurrency ?? 'EUR'),
        isAvailable,
        runDate: live == null && row ? row.runDate : (runDate ?? ''),
      });
    }

    const prices = new Map(variants.map((variant) => [keyOf(variant), variant.next]));

    if (runDate) {
      const removed = stored.filter((row) => !candidates.has(keyOf(row)));

      await this.variantsRepository.saveRun(
        plan.id,
        rows,
        removed.map((row) => row.id),
      );
    }

    return {
      defaultBase: defaultKey ? (prices.get(keyOf(defaultKey)) ?? null) : null,
      defaultProvider,
      variants,
      priceOf: async (key, diskSizeGb) => {
        if (diskSizeGb === undefined || this.sameDisk(plan, key.providerId, diskSizeGb)) {
          return prices.get(keyOf(key)) ?? null;
        }

        return priceOfType((await catalogOf(key.providerId, key.region, diskSizeGb))?.get(key.serverType));
      },
    };
  }

  /** Keeps the previous price while a converted price only moved with the exchange rate. */
  steady(provider: string, previous: number | null | undefined, live: number): number {
    if (
      previous != null &&
      previous > 0 &&
      this.providerServerTypesService.isConvertedCatalog?.(provider) &&
      Math.abs(live - previous) / previous < FX_CONVERTED_PRICE_RECALC_TOLERANCE
    ) {
      return previous;
    }

    return live;
  }

  /** The disk only matters to providers with regional catalogs, which bill it on top of the server. */
  private sameDisk(plan: ServicePlanEntity, provider: string, diskSizeGb: unknown): boolean {
    return (
      !this.providerServerTypesService.isRegionalCatalog?.(provider) ||
      normalizeDiskSizeGb(normalizeDisk(diskSizeGb)) ===
        normalizeDiskSizeGb(normalizeDisk(plan.providerConfigDefaults?.[DISK_SIZE_CONFIG_KEY]))
    );
  }

  private staticCatalogOptions(plan: ServicePlanEntity, provider: string): ServerTypeCatalogOptions | undefined {
    return this.providerServerTypesService.isRegionalCatalog?.(provider)
      ? catalogOptions(defaultRegionOf(plan, provider), plan.providerConfigDefaults?.[DISK_SIZE_CONFIG_KEY])
      : undefined;
  }

  private async locationsOf(
    planId: string,
    provider: string,
    providerDefaults: Record<string, string>,
  ): Promise<string[]> {
    try {
      return (await this.providerLocationsService.getLocations(provider, providerDefaults)).map(({ id }) => id);
    } catch (error) {
      this.logger.warn(`No ${provider} regions for plan ${planId}: ${(error as Error).message}`);

      // Keep what is stored: the known regions still get fresh prices.
      return (await this.variantsRepository.findByPlanId(planId))
        .filter((row) => row.providerId === provider)
        .map((row) => row.region);
    }
  }
}

/** Provider, region and server type of an existing subscription item. */
export function planPriceKeyOfConfig(
  provider: string | null | undefined,
  config: Record<string, unknown> | null | undefined,
): PlanPriceKey | null {
  const serverType = typeof config?.['serverType'] === 'string' ? config['serverType'].trim() : '';

  return provider && serverType
    ? { providerId: provider, region: resolveProvisioningRegion(config ?? {}, provider), serverType }
    : null;
}

function defaultRegionOf(plan: ServicePlanEntity, provider: string): string {
  return (
    resolveDefaultGeographyForProvider(plan.providerConfigDefaults, provider) ?? resolveProvisioningRegion({}, provider)
  );
}

function defaultProviderOf(plan: ServicePlanEntity): string | null {
  return resolvePlanAllowedProviders(plan, plan.serviceType ?? {})[0] ?? null;
}

type ProviderSource = Partial<Pick<ServiceTypeEntity, 'provider' | 'allowedProviders'>>;

/** Providers the plan can run on: all allowed ones when customers choose, else only the first. */
function effectiveProviders(plan: ServicePlanEntity, serviceType: ProviderSource): string[] {
  const allowed = resolvePlanAllowedProviders(plan, serviceType);

  return plan.allowCustomerProviderSelection === true ? allowed : allowed.slice(0, 1);
}

function offersChoice(plan: ServicePlanEntity): boolean {
  return (
    plan.allowCustomerProviderSelection === true ||
    plan.allowCustomerLocationSelection === true ||
    plan.allowCustomerServerTypeSelection === true
  );
}

/** Whether customers can order a stored combination with the plan's current settings. */
export function allowedVariantFilter(
  plan: ServicePlanEntity,
  serviceType: ProviderSource,
): (key: PlanPriceKey) => boolean {
  const providers = effectiveProviders(plan, serviceType);

  return ({ providerId, region, serverType }) =>
    providers.includes(providerId) &&
    (plan.allowCustomerLocationSelection === true || region === defaultRegionOf(plan, providerId)) &&
    (plan.allowCustomerServerTypeSelection === true
      ? isServerTypeSelectable(plan, serverType)
      : serverType === resolveDefaultServerTypeForProvider(plan.providerConfigDefaults, providerId));
}

function normalizeDisk(value: unknown): number | undefined {
  const size = typeof value === 'string' && value.trim() ? Number(value) : value;

  return typeof size === 'number' && Number.isFinite(size) ? size : undefined;
}

function catalogOptions(region: string, diskSizeGb: unknown): ServerTypeCatalogOptions {
  const size = normalizeDisk(diskSizeGb);

  return size === undefined ? { region } : { region, diskSizeGb: size };
}

function priceOfType(type: ServerTypeDto | undefined): number | null {
  return type && !type.priceUnavailable && isUsablePrice(type.priceMonthly) ? type.priceMonthly : null;
}

function positiveNumber(value: string | null | undefined): number | null {
  const parsed = Number(value);

  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

/** The stored price replaces the catalog's; the hourly and original prices would no longer match it. */
function withBasePrice(type: ServerTypeDto, basePrice: number | undefined): ServerTypeDto {
  if (basePrice === undefined || basePrice === type.priceMonthly) {
    return type;
  }

  const {
    priceHourly: _priceHourly,
    providerPriceMonthly: _providerPriceMonthly,
    providerPriceHourly: _providerPriceHourly,
    providerCurrency: _providerCurrency,
    priceUnavailable: _priceUnavailable,
    ...rest
  } = type;

  return { ...rest, priceMonthly: basePrice, currency: 'EUR' };
}
