import { buildProviderLocationCatalog } from '@forepath/shared/backend/util-provisioning-geography';
import { isKnownCurrency, normalizeCurrency } from '@forepath/shared/shared/util-currency';
import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';

import {
  CustomerCloudAccountMode,
  CustomerCloudPricingMode,
  normalizeCustomerCloudAccountMode,
  normalizeCustomerCloudPricingMode,
} from '../cloud-accounts/constants/customer-cloud.constants';
import {
  addonPricingViewFor,
  ignoresInfrastructureBase,
  planPricingViewFor,
  priceVariantOf,
} from '../cloud-accounts/utils/customer-cloud-pricing.utils';
import type {
  PublicPlanBuilderAddonDto,
  PublicPlanBuilderOptionsDto,
  PublicPlanBuilderOsImageDto,
  PublicPlanBuilderServerTypeDto,
  PublicPlanEstimateDto,
  PublicPlanEstimateRequestDto,
} from '../dto/public-plan-builder.dto';
import type { ServicePlanEntity } from '../entities/service-plan.entity';
import { AddonsRepository } from '../repositories/addons.repository';
import { ServicePlansRepository } from '../repositories/service-plans.repository';
import { partitionAddonsByProviderCompatibility } from '../utils/addon-compatibility.utils';
import { roundCurrencyAmount } from '../utils/currency-amount.util';
import {
  BUILTIN_PROVISIONING_COMPATIBLE_OS_IMAGES,
  DEFAULT_OS_IMAGE_ID,
  isOsImageCompatible,
  pickPreferredOsImage,
  resolveDefaultOsImageForProvider,
  resolveSelectableOsImages,
  sortOsImageIdsNewestFirst,
} from '../utils/os-image.utils';
import { resolvePlanTaxCategory } from '../utils/plan-tax.utils';
import { isPlanOrderable, isProviderUsable } from '../utils/provider-availability.utils';
import { fallbackRegionOf } from '../utils/provider-defaults.utils';
import { normalizeStoredProviderDefaults } from '../utils/provider-env-defaults.utils';
import { resolveDefaultGeographyForProvider } from '../utils/provider-location.utils';
import { resolvePlanAllowedProviders } from '../utils/provider-selection.utils';
import {
  allowsAnyServerType,
  isServerTypeSelectable,
  normalizeServerTypeByProvider,
  resolveDefaultServerTypeForProvider,
  SERVER_TYPE_BY_PROVIDER_KEY,
} from '../utils/provider-server-type.utils';
import { resolvePlanProvisioningOptions } from '../utils/scripts/plan-provisioning-options.utils';
import { isUsablePrice } from '../utils/server-type-billing.utils';

import { AddonChildrenService } from './addon-children.service';
import { AddonService } from './addon.service';
import { CustomerCatalogPricingService } from './customer-catalog-pricing.service';
import { InvoiceTaxContextService } from './invoice-tax-context.service';
import { MeterService } from './meter.service';
import { OsImageSelectionService } from './os-image-selection.service';
import { PlanInfrastructurePriceService } from './plan-infrastructure-price.service';
import { PlanPricingPreviewService } from './plan-pricing-preview.service';
import { PricingService } from './pricing.service';
import { ProviderLocationsService } from './provider-locations.service';
import { ProviderRegistryService } from './provider-registry.service';
import {
  ProviderCatalogUnavailableException,
  ProviderPriceUnavailableException,
} from './provider-server-types.service';
import { TaxCalculationService } from './tax-calculation.service';

interface BuilderSelection {
  plan: ServicePlanEntity;
  customerCloud: boolean;
  providers: string[];
  provider: string | null;
  /** The platform has no credentials for the provider: only an own cloud account can list its servers. */
  unlisted: boolean;
  providerDefaults: Record<string, string> | undefined;
}

/** An offered add-on with its operating system compatibility list, before the images are known. */
type BuilderAddon = Omit<PublicPlanBuilderAddonDto, 'priceGross' | 'incompatibleOsImages'> & {
  compatibleOsImages: readonly string[] | null | undefined;
};

/**
 * Price calculator for visitors without an account: what a plan offers (providers, regions, server types, add-ons) and
 * what a selection costs. Uses the pricing of real orders ({@link PlanPricingPreviewService}) with the issuer's
 * domestic tax. Only final prices leave this service: never provider prices, margins or credential details.
 */
@Injectable()
export class PublicPlanBuilderService {
  private readonly logger = new Logger(PublicPlanBuilderService.name);

  constructor(
    private readonly servicePlansRepository: ServicePlansRepository,
    private readonly addonsRepository: AddonsRepository,
    private readonly planPrices: PlanInfrastructurePriceService,
    private readonly preview: PlanPricingPreviewService,
    private readonly pricingService: PricingService,
    private readonly taxCalculationService: TaxCalculationService,
    private readonly invoiceTaxContextService: InvoiceTaxContextService,
    private readonly customerCatalogPricing: CustomerCatalogPricingService,
    private readonly providerLocations: ProviderLocationsService,
    private readonly providerRegistry: ProviderRegistryService,
    private readonly addonService: AddonService,
    private readonly addonChildren: AddonChildrenService,
    private readonly meterService: MeterService,
    private readonly osImageSelection: OsImageSelectionService,
  ) {}

  async options(
    planId: string,
    request: { provider?: string; region?: string; customerCloud?: boolean; currency?: string },
  ): Promise<PublicPlanBuilderOptionsDto> {
    const currency = this.resolveCurrency(request.currency);
    const selection = await this.resolveSelection(planId, request);
    const { plan, provider, customerCloud } = selection;
    const [regions, taxOf, addons, planMeters] = await Promise.all([
      this.regionsOf(selection),
      this.taxer(plan),
      this.addonsOf(selection, currency),
      this.meterService.listEffectivePlanMeters(plan.id, plan.serviceTypeId),
    ]);
    const region = this.resolveRegion(selection, regions, request.region);
    const [serverTypes, osImages] = await Promise.all([
      this.serverTypesOf(selection, region, currency, taxOf),
      this.osImagesOf(
        selection,
        region,
        addons.filter((addon) => addon.mandatory),
      ),
    ]);
    const planOsImage = resolveDefaultOsImageForProvider(plan.providerConfigDefaults, provider);
    const osImage = pickPreferredOsImage(
      osImages.map(({ id }) => id),
      planOsImage ?? DEFAULT_OS_IMAGE_ID,
    );
    const systemOfOrder = osImage ?? planOsImage;
    const defaultType = resolveDefaultServerTypeForProvider(plan.providerConfigDefaults, provider);

    return {
      planId: plan.id,
      currency,
      taxRate: taxOf(0).taxRate,
      billingIntervalType: plan.billingIntervalType,
      billingIntervalValue: plan.billingIntervalValue,
      customerCloudAccountMode: normalizeCustomerCloudAccountMode(plan.customerCloudAccountMode),
      customerCloud,
      allowCustomerProviderSelection: plan.allowCustomerProviderSelection === true,
      allowCustomerLocationSelection: plan.allowCustomerLocationSelection === true,
      allowCustomerServerTypeSelection: plan.allowCustomerServerTypeSelection === true,
      allowCustomerOsImageSelection: plan.allowCustomerOsImageSelection === true,
      providers: selection.providers.map((id) => ({
        id,
        name: this.providerRegistry.getProvider(id)?.displayName ?? id,
      })),
      provider,
      regions,
      region,
      serverTypes: serverTypes ?? [],
      serverType: selection.unlisted
        ? unlistedServerTypeOf(selection)
        : ((serverTypes?.find((type) => type.id === defaultType) ?? serverTypes?.[0])?.id ?? null),
      ...(serverTypes === null ? { serverTypesUnavailable: true } : {}),
      ...(selection.unlisted && plan.allowCustomerServerTypeSelection === true ? { serverTypesAtOrder: true } : {}),
      osImages,
      osImage,
      addons: addons.map(({ compatibleOsImages, ...addon }) => ({
        ...addon,
        priceGross: addon.priceNet === null ? null : taxOf(addon.priceNet).totalGross,
        preselected: addon.preselected && (!systemOfOrder || isOsImageCompatible(systemOfOrder, compatibleOsImages)),
        incompatibleOsImages: osImages.map(({ id }) => id).filter((id) => !isOsImageCompatible(id, compatibleOsImages)),
      })),
      usageBased: planMeters.length > 0,
    };
  }

  async estimate(planId: string, dto: PublicPlanEstimateRequestDto): Promise<PublicPlanEstimateDto> {
    const currency = this.resolveCurrency(dto.currency);
    const selection = await this.resolveSelection(planId, dto);
    const { plan, provider, customerCloud } = selection;
    const region = this.resolveRegion(
      selection,
      plan.allowCustomerLocationSelection === true && dto.region ? await this.regionsOf(selection) : [],
      dto.region,
    );
    const serverType = await this.resolveServerType(selection, region, dto.serverType);
    const addons = dto.addonIds ?? [];

    try {
      const result = await this.preview.previewAnonymous(currency, {
        planId: plan.id,
        addonIds: addons,
        customerCloud,
        requestedConfig: {
          ...(plan.allowCustomerProviderSelection === true && provider ? { provider } : {}),
          ...(plan.allowCustomerLocationSelection === true && region ? { region } : {}),
          ...(plan.allowCustomerServerTypeSelection === true && serverType ? { serverType } : {}),
        },
      });

      // Built field by field: the preview also carries base price and margins.
      return {
        planId: plan.id,
        currency,
        billingIntervalType: plan.billingIntervalType,
        billingIntervalValue: plan.billingIntervalValue,
        customerCloud,
        selection: { provider, region, serverType },
        planNet: roundCurrencyAmount(result.totalPrice, currency),
        addons: result.addonLines
          .filter((line) => !('invalid' in line && line.invalid))
          .map((line) => ({ id: line.addonId, name: line.name, priceNet: line.periodPrice })),
        totalNet: result.grandTotal,
        taxRate: result.taxRate,
        taxTotal: result.taxTotal,
        totalGross: result.totalGross,
        ...('priceUnavailable' in result && result.priceUnavailable ? { priceUnavailable: true } : {}),
        ...(result.firstPeriod ? { firstPeriod: result.firstPeriod } : {}),
        ...(result.setup ? { setup: result.setup } : {}),
        ...(result.firstRate ? { firstRate: result.firstRate } : {}),
      };
    } catch (error) {
      if (isCatalogProblem(error) && selection.unlisted) {
        return {
          planId: plan.id,
          currency,
          billingIntervalType: plan.billingIntervalType,
          billingIntervalValue: plan.billingIntervalValue,
          customerCloud,
          selection: { provider, region, serverType },
          planNet: 0,
          addons: [],
          totalNet: 0,
          taxRate: (await this.taxer(plan))(0).taxRate,
          taxTotal: 0,
          totalGross: 0,
          priceAtOrder: true,
        };
      }

      if (isCatalogProblem(error)) {
        this.logger.warn(`No public estimate for plan ${plan.id}: ${error.message}`);

        // The reason may name missing platform credentials.
        throw new ServiceUnavailableException('Prices are currently unavailable; try again later');
      }

      throw error;
    }
  }

  private async resolveSelection(
    planId: string,
    request: { provider?: string; customerCloud?: boolean },
  ): Promise<BuilderSelection> {
    const plan = await this.servicePlansRepository.findById(planId);

    // Same visibility as the public offerings: everything else answers alike.
    if (!plan || !plan.isActive || !isPlanOrderable(plan, plan.serviceType)) {
      throw new NotFoundException('Plan not found');
    }

    const serviceType = plan.serviceType ?? {};
    const allowed = resolvePlanAllowedProviders(plan, serviceType);
    const offered = plan.allowCustomerProviderSelection === true ? allowed : allowed.slice(0, 1);
    const usable = offered.filter((id) => isProviderUsable(id, serviceType));
    const mode = normalizeCustomerCloudAccountMode(plan.customerCloudAccountMode);
    const customerCloud =
      mode === CustomerCloudAccountMode.REQUIRED ||
      (mode === CustomerCloudAccountMode.OPTIONAL && (request.customerCloud === true || usable.length === 0));
    // Own accounts bring their credentials: without the platform's, a price that depends on the server follows in the
    // order, so providers with a price are preselected.
    const fixedPrice =
      normalizeCustomerCloudPricingMode(plan.customerCloudPricingMode) === CustomerCloudPricingMode.CUSTOM ||
      (plan.autoRecalculatePriceDaily !== true && plan.allowCustomerServerTypeSelection !== true);
    const providers = customerCloud ? offered : usable;
    const requested = plan.allowCustomerProviderSelection === true ? request.provider?.trim() : undefined;

    if (requested && !providers.includes(requested)) {
      throw new BadRequestException('This provider is not available for the plan');
    }

    const provider = requested || ((fixedPrice ? undefined : usable[0]) ?? providers[0] ?? null);

    return {
      plan,
      customerCloud,
      providers,
      provider,
      unlisted: provider !== null && !usable.includes(provider),
      providerDefaults: plan.serviceType
        ? normalizeStoredProviderDefaults(plan.serviceType.providerDefaults)
        : undefined,
    };
  }

  private async regionsOf({
    plan,
    provider,
    providerDefaults,
  }: BuilderSelection): Promise<PublicPlanBuilderOptionsDto['regions']> {
    if (!provider) {
      return [];
    }

    const locations = await this.providerLocations.getLocations(provider, providerDefaults).catch((error: Error) => {
      this.logger.warn(`Using the built-in locations of ${provider}: ${error.message}`);

      // Own cloud accounts may use providers the platform has no credentials for.
      return buildProviderLocationCatalog(provider, null);
    });
    const regions = locations.map(({ id, name, city, country }) => ({
      id,
      name,
      ...(city ? { city } : {}),
      ...(country ? { country } : {}),
    }));

    if (plan.allowCustomerLocationSelection === true) {
      return regions;
    }

    const fixed = defaultRegionOf(plan, provider);

    return regions.filter((region) => region.id === fixed);
  }

  private resolveRegion(
    { plan, provider }: BuilderSelection,
    regions: PublicPlanBuilderOptionsDto['regions'],
    requested: string | undefined,
  ): string | null {
    if (!provider) {
      return null;
    }

    const region = plan.allowCustomerLocationSelection === true ? requested?.trim() : undefined;

    // Only listed regions may reach the provider's API or price list.
    if (region && !regions.some((candidate) => candidate.id === region)) {
      throw new BadRequestException('This region is not available for the plan');
    }

    return region || defaultRegionOf(plan, provider) || null;
  }

  private async resolveServerType(
    selection: BuilderSelection,
    region: string | null,
    requested: string | undefined,
  ): Promise<string | null> {
    const { plan, provider, providerDefaults, unlisted } = selection;
    const defaultType = resolveDefaultServerTypeForProvider(plan.providerConfigDefaults, provider);

    if (plan.allowCustomerServerTypeSelection !== true || !requested) {
      return unlisted ? unlistedServerTypeOf(selection) : defaultType;
    }

    // Without a list nothing but the plan's own type is known to exist.
    if (
      !isServerTypeSelectable(plan, requested) ||
      (unlisted && allowsAnyServerType(plan) && requested !== defaultType)
    ) {
      throw new BadRequestException('This server type is not available for the plan');
    }

    try {
      await this.planPrices.assertServerTypeOffered({
        plan,
        provider,
        region,
        serverType: requested,
        providerDefaults,
        priced: false,
      });
    } catch (error) {
      if (isCatalogProblem(error)) {
        this.logger.warn(`Server type of plan ${plan.id} not checked: ${error.message}`);

        throw new ServiceUnavailableException('Prices are currently unavailable; try again later');
      }

      throw error;
    }

    return requested;
  }

  /** Server types of the plan in the region; null when the provider's price list cannot be read. */
  private async serverTypesOf(
    { plan, provider, customerCloud, providerDefaults }: BuilderSelection,
    region: string | null,
    currency: string,
    taxOf: Taxer,
  ): Promise<PublicPlanBuilderServerTypeDto[] | null> {
    if (!provider || !isProviderUsable(provider, plan.serviceType ?? {})) {
      return [];
    }

    const choice = plan.allowCustomerServerTypeSelection === true;
    const defaultType = resolveDefaultServerTypeForProvider(plan.providerConfigDefaults, provider);
    const anyType = allowsAnyServerType(plan);
    const view = planPricingViewFor(plan, priceVariantOf(customerCloud));
    const priced = choice && !ignoresInfrastructureBase(view);

    try {
      const types = await this.planPrices.serverTypesForPlan(plan, provider, region ?? undefined, providerDefaults);

      return await Promise.all(
        types
          .filter((type) => (choice ? isServerTypeSelectable(plan, type.id) : type.id === defaultType))
          // Without an allow-list nothing else keeps types out that cannot be ordered because they have no price.
          .filter((type) => !anyType || !priced || type.priceUnavailable || isUsablePrice(type.priceMonthly))
          .sort((a, b) => (anyType ? a.cores - b.cores || a.memory - b.memory || a.id.localeCompare(b.id) : 0))
          .map(async (type) => {
            const priceNet =
              priced && type.priceMonthly != null && Number.isFinite(type.priceMonthly)
                ? await this.customerCatalogPricing.deriveAmount(
                    this.pricingService.calculate(view, type.priceMonthly).totalPrice,
                    currency,
                  )
                : null;

            return {
              id: type.id,
              name: type.name,
              cores: type.cores,
              memory: type.memory,
              disk: type.disk,
              ...(type.architecture ? { architecture: type.architecture } : {}),
              priceNet: priceNet === null ? null : roundCurrencyAmount(priceNet, currency),
              priceGross: priceNet === null ? null : taxOf(priceNet).totalGross,
            };
          }),
      );
    } catch (error) {
      if (isCatalogProblem(error)) {
        return null;
      }

      throw error;
    }
  }

  /**
   * Images customers may choose from in the region: provider catalog within the plan's allow-list that fit one of its
   * provisioning options and every mandatory add-on. Empty without the choice, and when the catalog cannot be read
   * (own cloud accounts may use providers the platform has no credentials for): the order asks for the system then.
   */
  private async osImagesOf(
    { plan, provider, providerDefaults }: BuilderSelection,
    region: string | null,
    mandatoryAddons: readonly BuilderAddon[],
  ): Promise<PublicPlanBuilderOsImageDto[]> {
    if (plan.allowCustomerOsImageSelection !== true || !provider) {
      return [];
    }

    try {
      const catalog = (await this.osImageSelection.getCatalog(provider, providerDefaults)).filter(
        (image) => !region || !image.regions?.length || image.regions.includes(region),
      );
      const options = await Promise.all(
        resolvePlanProvisioningOptions(plan.providerConfigDefaults).map((option) =>
          this.osImageSelection.compatibilityForOption(option),
        ),
      );
      const selectable = new Set(
        (options.length ? options : [BUILTIN_PROVISIONING_COMPATIBLE_OS_IMAGES]).flatMap((patterns) =>
          resolveSelectableOsImages({
            catalogIds: catalog.map(({ id }) => id),
            allowedOsImages: plan.allowedOsImages ?? [],
            restrictToAllowed: true,
            compatibilityLists: [patterns, ...mandatoryAddons.map((addon) => addon.compatibleOsImages)],
          }),
        ),
      );

      return sortOsImageIdsNewestFirst([...selectable]).flatMap((id) => {
        const image = catalog.find((entry) => entry.id === id);

        return image
          ? [
              {
                id,
                label: image.label,
                distribution: image.distribution,
                version: image.version,
                architectures: image.architectures,
              },
            ]
          : [];
      });
    } catch (error) {
      this.logger.warn(`No operating systems of ${provider} for plan ${plan.id}: ${(error as Error).message}`);

      return [];
    }
  }

  /** Add-ons the plan offers on the provider; mandatory ones (including implied child add-ons) are marked. */
  private async addonsOf(
    { plan, provider, customerCloud }: BuilderSelection,
    currency: string,
  ): Promise<BuilderAddon[]> {
    if (!plan.serviceTypeId || !provider || !this.addonService.providerSupportsAddons(provider)) {
      return [];
    }

    const { addonIds, allowedIds } = await this.addonChildren.expandPlanOrderAddons({
      plan,
      requestedAddonIds: [],
      requestedConfig: { provider },
      addonsSupported: true,
    });
    const mandatory = new Set(addonIds);
    const rows = (await this.addonsRepository.findByIds([...new Set([...addonIds, ...allowedIds])])).filter(
      (addon) => addon.isActive,
    );
    const { compatible } = partitionAddonsByProviderCompatibility(rows, provider);
    const views = compatible.map((addon) => addonPricingViewFor(addon, priceVariantOf(customerCloud)));
    const prices = await this.customerCatalogPricing.addonBasePrices(views, currency);

    return (
      await Promise.all(
        views.map(async (addon) => {
          const priceNet = this.customerCatalogPricing.addonPeriodPrice(addon, plan, prices.get(addon.id), currency);
          const usageBased = (await this.meterService.listAddonMeters(addon.id)).length > 0;

          return {
            id: addon.id,
            name: addon.name,
            description: addon.description ?? null,
            mandatory: mandatory.has(addon.id),
            priceNet,
            usageBased,
            preselected: !mandatory.has(addon.id) && priceNet === 0 && !usageBased,
            compatibleOsImages: addon.compatibleOsImages,
            feature: addon.isIntegrated ? (addon.moduleKey ?? null) : null,
            fields: this.addonService
              .getOrderFieldsForAddon(addon)
              .flatMap(({ key, label, options, defaultValue }) =>
                options ? [{ key, label, options, defaultValue: defaultValue ?? null }] : [],
              ),
          };
        }),
      )
    ).sort((a, b) => Number(b.mandatory) - Number(a.mandatory) || a.name.localeCompare(b.name));
  }

  private async taxer(plan: ServicePlanEntity): Promise<Taxer> {
    const context = await this.invoiceTaxContextService.resolveIssuerDefault();
    const taxCategory = resolvePlanTaxCategory(plan);

    return (net) => {
      const totals = this.taxCalculationService.computeLines(
        [{ description: 'Subscription period', quantity: 1, unitPriceNet: net, taxCategory }],
        { taxTreatment: context.treatment, forceChargeNonEuIssuerEuB2b: context.forceChargeNonEuIssuerEuB2b },
      );

      return { totalGross: totals.totalGross, taxRate: totals.lines[0]?.taxRate ?? 0 };
    };
  }

  private resolveCurrency(currency: string | undefined): string {
    if (!currency?.trim()) {
      return this.customerCatalogPricing.tenantDefaultCurrency();
    }

    const code = normalizeCurrency(currency);

    if (!isKnownCurrency(code)) {
      throw new BadRequestException(`Unknown currency ${code}`);
    }

    return code;
  }
}

type Taxer = (net: number) => { totalGross: number; taxRate: number };

function defaultRegionOf(plan: ServicePlanEntity, provider: string): string {
  return resolveDefaultGeographyForProvider(plan.providerConfigDefaults, provider) ?? fallbackRegionOf(provider);
}

/** The plan's type for a provider the platform cannot ask; null when the plan names none (or does not allow it). */
function unlistedServerTypeOf({ plan, provider }: BuilderSelection): string | null {
  const primary = resolvePlanAllowedProviders(plan, plan.serviceType ?? {})[0];
  const own = normalizeServerTypeByProvider(plan.providerConfigDefaults?.[SERVER_TYPE_BY_PROVIDER_KEY])[provider ?? ''];
  // The plan-wide type belongs to the first provider: ids are provider-specific.
  const type =
    own ?? (provider === primary ? resolveDefaultServerTypeForProvider(plan.providerConfigDefaults, provider) : null);

  return type && (plan.allowCustomerServerTypeSelection !== true || isServerTypeSelectable(plan, type)) ? type : null;
}

function isCatalogProblem(error: unknown): error is Error {
  return error instanceof ProviderCatalogUnavailableException || error instanceof ProviderPriceUnavailableException;
}
