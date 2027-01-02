import { DEFAULT_CURRENCY, normalizeCurrency } from '@forepath/shared/shared/util-currency';
import { BadRequestException, Injectable, Logger, Optional } from '@nestjs/common';

import {
  CustomerCloudCredentialsService,
  resolveItemProviderDefaults,
} from '../cloud-accounts/services/customer-cloud-credentials.service';
import { addonPricingViewFor, planPricingViewFor } from '../cloud-accounts/utils/customer-cloud-pricing.utils';
import { CONFIG_CHANGE_ERROR_CODES, throwConfigChangeBadRequest } from '../constants/config-change-error.constants';
import type { ConfigChangeErrorCode } from '../constants/config-change-error.constants';
import type {
  ConfigChangeAmountsDto,
  ConfigChangeDisclaimerDto,
  ConfigChangeDiscountDto,
  ConfigChangeEligibilityDto,
  ConfigChangeLockedAddonDto,
  ConfigChangePreviewResponseDto,
} from '../dto/config-change-preview-response.dto';
import type { ConfigChangeRequestDto } from '../dto/config-change-request.dto';
import type { ConfigChangeResponseDto } from '../dto/config-change-response.dto';
import { BillingEmailPublisher } from '../email/billing-email.publisher';
import type { AddonEntity } from '../entities/addon.entity';
import type { ServicePlanEntity } from '../entities/service-plan.entity';
import type { SubscriptionAddonEntity } from '../entities/subscription-addon.entity';
import type {
  ConfigChangeAddonFirstRates,
  SubscriptionConfigChangeDisclaimerSnapshot,
  SubscriptionConfigChangeEntity,
  SubscriptionConfigChangeRequestedPayload,
} from '../entities/subscription-config-change.entity';
import type { SubscriptionItemEntity } from '../entities/subscription-item.entity';
import { ProvisioningStatus } from '../entities/subscription-item.entity';
import { SubscriptionEntity, SubscriptionStatus } from '../entities/subscription.entity';
import { BillingNotificationPublisher } from '../notifications/billing-notification.publisher';
import { AddonsRepository } from '../repositories/addons.repository';
import { PromotionRedemptionsRepository } from '../repositories/promotion-redemptions.repository';
import { ServicePlansRepository } from '../repositories/service-plans.repository';
import { SubscriptionAddonsRepository } from '../repositories/subscription-addons.repository';
import { SubscriptionConfigChangesRepository } from '../repositories/subscription-config-changes.repository';
import { SubscriptionItemsRepository } from '../repositories/subscription-items.repository';
import { SubscriptionsRepository } from '../repositories/subscriptions.repository';
import { collectRequiredAddonIds, expandAddonSelection } from '../utils/addon-children.utils';
import { isAddonCompatibleWithProvider } from '../utils/addon-compatibility.utils';
import { assertAddonConfigsValid } from '../utils/addon-config.utils';
import { convertAddonPriceToPlanPeriod } from '../utils/addon-pricing.util';
import { moduleKeyOfAddon } from '../utils/addon-runtime-guard.utils';
import { roundCurrencyAmount } from '../utils/currency-amount.util';
import { addonRatedPrice, restorePriceChangeRates } from '../utils/first-rate.util';
import { isOsImageCompatible, isValidOsImageId, OS_IMAGE_CONFIG_KEY } from '../utils/os-image.utils';
import { parsePlanAllowedAddonIds, parsePlanMandatoryAddonIds } from '../utils/plan-addons.utils';
import { subscriptionPlan } from '../utils/plan-commercial-pricing.utils';
import { resolveProvisioningRegion } from '../utils/provider-location.utils';
import { resolveItemProvider } from '../utils/provider-selection.utils';
import {
  allowsAnyServerType,
  assertServerTypeAllowed,
  normalizeAllowedServerTypes,
} from '../utils/provider-server-type.utils';
import { resolveSubscriptionBillingBaseOverride } from '../utils/server-type-billing.utils';
import { extractSubscriptionCurrencyPricing } from '../utils/subscription-currency-pricing.util';

import { AddonChildrenService } from './addon-children.service';
import { AddonRuntimeGuardService } from './addon-runtime-guard.service';
import { AddonService } from './addon.service';
import { DISK_SIZE_CONFIG_KEY, PlanInfrastructurePriceService } from './plan-infrastructure-price.service';
import { PricingService } from './pricing.service';
import { ProviderCatalogDispatchService } from './provider-catalog-dispatch.service';
import { ProviderRegistryService } from './provider-registry.service';
import { ProviderServerTypesService } from './provider-server-types.service';
import { StartRatesService } from './start-rates.service';
import { SubscriptionChargePeriodService } from './subscription-charge-period.service';
import { SubscriptionCurrencyPricingService } from './subscription-currency-pricing.service';

type ServerTypeDirection = 'none' | 'upgrade' | 'downgrade';

interface ConfigChangeContext {
  subscription: SubscriptionEntity;
  plan: ServicePlanEntity;
  items: SubscriptionItemEntity[];
  activeAddons: SubscriptionAddonEntity[];
  latestChange: SubscriptionConfigChangeEntity | null;
  provider?: string;
  customerCloudAccountId?: string;
  providerDefaults?: Record<string, string>;
  currentServerType?: string;
  /** Canonical OS image the server was created from (configSnapshot.osImage); undefined when unknown. */
  currentOsImage?: string;
  /** Provisioning option of the subscription's server item (`service` / `scriptId` of its snapshot). */
  provisioning?: { service: string; scriptId?: string } | null;
}

interface ResolvedConfigChange {
  targetServerType?: string;
  serverTypeDirection: ServerTypeDirection;
  newInfraBaseNet?: number;
  addonsToAdd: AddonEntity[];
  addonsToRemove: SubscriptionAddonEntity[];
  addonConfigs?: Record<string, Record<string, string>>;
  /** Rate frozen for the added addons (non-EUR subscriptions whose pricing basis has no rate); set by pricing. */
  addonCurrencyRate?: SubscriptionConfigChangeRequestedPayload['addonCurrencyRate'];
}

/** Subscription addon states that still count as provisioned (or about to be) for billing. */
const ACTIVE_ADDON_STATUSES: ReadonlySet<string> = new Set(['pending', 'active']);

/**
 * Customer-facing entry point for mid-life subscription configuration changes
 * (server type resize, addon add/remove). It validates and prices the request and
 * records a pending change row; applying it is the job worker's responsibility.
 */
@Injectable()
export class SubscriptionConfigChangeService {
  private readonly logger = new Logger(SubscriptionConfigChangeService.name);

  constructor(
    private readonly subscriptionsRepository: SubscriptionsRepository,
    private readonly servicePlansRepository: ServicePlansRepository,
    private readonly subscriptionItemsRepository: SubscriptionItemsRepository,
    private readonly subscriptionAddonsRepository: SubscriptionAddonsRepository,
    private readonly addonsRepository: AddonsRepository,
    private readonly configChangesRepository: SubscriptionConfigChangesRepository,
    private readonly promotionRedemptionsRepository: PromotionRedemptionsRepository,
    private readonly chargePeriods: SubscriptionChargePeriodService,
    private readonly providerRegistry: ProviderRegistryService,
    private readonly providerCatalogDispatchService: ProviderCatalogDispatchService,
    private readonly providerServerTypesService: ProviderServerTypesService,
    private readonly pricingService: PricingService,
    private readonly addonService: AddonService,
    private readonly billingNotificationPublisher: BillingNotificationPublisher,
    private readonly billingEmailPublisher: BillingEmailPublisher,
    private readonly addonChildren: AddonChildrenService,
    private readonly planPrices: PlanInfrastructurePriceService,
    @Optional() private readonly subscriptionCurrencyPricing?: SubscriptionCurrencyPricingService,
    @Optional() private readonly runtimeGuard?: AddonRuntimeGuardService,
    @Optional() private readonly cloudCredentials?: CustomerCloudCredentialsService,
    @Optional() private readonly startRates?: StartRatesService,
  ) {}

  async getEligibility(subscriptionId: string, userId: string): Promise<ConfigChangeEligibilityDto> {
    const context = await this.loadContext(subscriptionId, userId);

    return await this.buildEligibility(context);
  }

  async preview(
    subscriptionId: string,
    userId: string,
    dto: ConfigChangeRequestDto,
  ): Promise<ConfigChangePreviewResponseDto> {
    const context = await this.loadContext(subscriptionId, userId);
    const resolved = await this.resolveRequest(context, dto);
    const amounts = await this.computeAmounts(context, resolved);

    return {
      eligibility: await this.buildEligibility(context),
      amounts,
      disclaimer: this.buildDisclaimer(amounts, resolved),
      discounts: await this.loadDiscounts(subscriptionId),
    };
  }

  async submit(subscriptionId: string, userId: string, dto: ConfigChangeRequestDto): Promise<ConfigChangeResponseDto> {
    const context = await this.loadContext(subscriptionId, userId);
    const resolved = await this.resolveRequest(context, dto);

    // Previews may still miss required settings; the queued change must not fail on them later.
    assertAddonConfigsValid(resolved.addonsToAdd, resolved.addonConfigs, { complete: true });

    const amounts = await this.computeAmounts(context, resolved);
    const disclaimer = this.buildDisclaimer(amounts, resolved);
    const claimed = await this.subscriptionsRepository.compareAndSetStatus(
      subscriptionId,
      SubscriptionStatus.ACTIVE,
      SubscriptionStatus.PENDING_CONFIG_CHANGE,
    );

    if (!claimed) {
      throwConfigChangeBadRequest(
        CONFIG_CHANGE_ERROR_CODES.NOT_ELIGIBLE,
        'Subscription is no longer active; the configuration change was not accepted',
      );
    }

    let change: SubscriptionConfigChangeEntity;

    try {
      change = await this.configChangesRepository.create({
        subscriptionId,
        status: 'pending',
        requestedPayload: this.buildRequestedPayload(resolved),
        billingDisclaimerSnapshot: this.buildDisclaimerSnapshot(amounts, disclaimer),
        appliedSteps: [],
        reclaimCount: 0,
        requestedAt: new Date(),
      });
    } catch (error) {
      await this.releaseSubscriptionClaim(subscriptionId);

      throw error;
    }

    const updated = await this.subscriptionsRepository.findByIdOrThrow(subscriptionId);

    this.billingNotificationPublisher.publishConfigChangeRequested(updated, context.plan, {
      configChangeId: change.id,
    });
    await this.billingEmailPublisher.publishConfigChangeRequested(updated, context.plan.name);

    return this.mapToResponse(change);
  }

  mapToResponse(change: SubscriptionConfigChangeEntity): ConfigChangeResponseDto {
    return {
      id: change.id,
      status: change.status,
      errorCode: change.errorCode ?? null,
      errorMessage: change.errorMessage ?? null,
      appliedSteps: change.appliedSteps ?? [],
      billingOutcome: change.billingOutcome ?? null,
      requestedAt: change.requestedAt,
      processedAt: change.processedAt ?? null,
    };
  }

  private async loadContext(subscriptionId: string, userId: string): Promise<ConfigChangeContext> {
    const subscription = await this.subscriptionsRepository.findByIdOrThrow(subscriptionId);

    if (subscription.userId !== userId) {
      throw new BadRequestException('Subscription does not belong to user');
    }

    const plan = subscriptionPlan(await this.servicePlansRepository.findByIdOrThrow(subscription.planId), subscription);
    const items = await this.subscriptionItemsRepository.findBySubscription(subscriptionId);
    const activeAddons = (await this.subscriptionAddonsRepository.findBySubscriptionId(subscriptionId)).filter((row) =>
      ACTIVE_ADDON_STATUSES.has(row.status),
    );
    const latestChange = await this.configChangesRepository.findLatestForSubscription(subscriptionId);
    const itemWithServiceType = items.find((item) => item.serviceType);
    const provider = itemWithServiceType ? (resolveItemProvider(itemWithServiceType) ?? undefined) : undefined;

    return {
      subscription,
      plan,
      items,
      activeAddons,
      latestChange,
      provider,
      customerCloudAccountId: itemWithServiceType?.customerCloudAccountId ?? undefined,
      providerDefaults: itemWithServiceType
        ? await resolveItemProviderDefaults(this.cloudCredentials, itemWithServiceType, provider)
        : {},
      currentServerType: this.resolveCurrentServerType(items),
      currentOsImage: this.resolveCurrentOsImage(items),
      provisioning: this.resolveProvisioning(items),
    };
  }

  private serverConfig(items: SubscriptionItemEntity[]): Record<string, unknown> {
    return items.find((item) => item.configSnapshot?.['serverType'])?.configSnapshot ?? {};
  }

  private resolveProvisioning(items: SubscriptionItemEntity[]): { service: string; scriptId?: string } | null {
    for (const item of items) {
      const service = item.configSnapshot?.['service'];

      if (typeof service === 'string' && service.trim()) {
        const scriptId = item.configSnapshot?.['scriptId'];

        return {
          service: service.trim(),
          ...(typeof scriptId === 'string' && scriptId.trim() ? { scriptId: scriptId.trim() } : {}),
        };
      }
    }

    return null;
  }

  private resolveCurrentServerType(items: SubscriptionItemEntity[]): string | undefined {
    for (const item of items) {
      const value = item.configSnapshot?.['serverType'];

      if (typeof value === 'string' && value.trim()) {
        return value.trim();
      }
    }

    return undefined;
  }

  private resolveCurrentOsImage(items: SubscriptionItemEntity[]): string | undefined {
    for (const item of items) {
      const value = item.configSnapshot?.[OS_IMAGE_CONFIG_KEY];

      if (isValidOsImageId(value)) {
        return value.trim().toLowerCase();
      }
    }

    return undefined;
  }

  private async buildEligibility(context: ConfigChangeContext): Promise<ConfigChangeEligibilityDto> {
    const detail = context.provider ? this.providerRegistry.getProvider(context.provider) : undefined;
    const hasPendingChange =
      context.latestChange?.status === 'pending' || context.latestChange?.status === 'processing';
    const activeAddonIds = context.activeAddons.map((row) => row.addonId);
    const planAddonIds = parsePlanAllowedAddonIds(context.plan.providerConfigDefaults);
    const planAddons = planAddonIds.length > 0 ? await this.addonsRepository.findByIds(planAddonIds) : [];
    const providerCompatibleAddonIds = new Set(
      planAddons
        .filter((addon) => addon.isActive)
        .filter((addon) => isAddonCompatibleWithProvider(addon, context.provider))
        // Addon scripts run on the existing server: only addons compatible with its OS image are offered.
        .filter(
          (addon) => !context.currentOsImage || isOsImageCompatible(context.currentOsImage, addon.compatibleOsImages),
        )
        .map((addon) => addon.id),
    );
    let reasonCode: ConfigChangeErrorCode | undefined;
    let reason: string | undefined;

    if (context.subscription.status !== SubscriptionStatus.ACTIVE) {
      reasonCode = CONFIG_CHANGE_ERROR_CODES.NOT_ELIGIBLE;
      reason = 'Only active subscriptions can be reconfigured';
    } else if (hasPendingChange) {
      reasonCode = CONFIG_CHANGE_ERROR_CODES.NOT_ELIGIBLE;
      reason = 'A configuration change is already in progress';
    } else if (this.hasIncompleteInitialServerProvisioning(context.items)) {
      reasonCode = CONFIG_CHANGE_ERROR_CODES.NOT_ELIGIBLE;
      reason = 'Subscription is still being provisioned';
    }

    return {
      canRequestChange: reasonCode === undefined,
      reasonCode,
      reason,
      hasPendingChange,
      provider: context.provider,
      ...(context.customerCloudAccountId ? { customerCloudAccountId: context.customerCloudAccountId } : {}),
      region: context.provider
        ? (resolveProvisioningRegion(this.serverConfig(context.items), context.provider) ?? undefined)
        : undefined,
      currentServerType: context.currentServerType,
      ...(context.currentOsImage ? { currentOsImage: context.currentOsImage } : {}),
      allowedServerTypes:
        context.plan.allowCustomerServerTypeSelection === true
          ? normalizeAllowedServerTypes(context.plan.allowedServerTypes)
          : [],
      allowsAnyServerType: allowsAnyServerType(context.plan),
      supportsServerTypeUpgrade: detail?.supportsServerTypeUpgrade === true,
      supportsServerTypeDowngrade: detail?.supportsServerTypeDowngrade === true,
      availableAddonIds: planAddonIds.filter(
        (id) => !activeAddonIds.includes(id) && providerCompatibleAddonIds.has(id),
      ),
      activeAddonIds,
      provisioningChildAddons: (await this.addonChildren.childLinksForSelection(context.provisioning)).map((link) => ({
        addonId: link.addonId,
        mandatory: link.mandatory,
      })),
      lockedAddons: await this.buildLockedAddons(context),
    };
  }

  /**
   * Active module addons that cannot be removed on their own: another active module requires them (built-in) or the
   * module's `guards.canDeactivate` refuses. Shown locked with the reason in the console.
   */
  private async buildLockedAddons(context: ConfigChangeContext): Promise<ConfigChangeLockedAddonDto[]> {
    if (!this.runtimeGuard || context.subscription.status !== SubscriptionStatus.ACTIVE) {
      return [];
    }

    const locked: ConfigChangeLockedAddonDto[] = [];

    for (const row of context.activeAddons) {
      const moduleKey = moduleKeyOfAddon(row.addon);

      if (!moduleKey || !row.addon) {
        continue;
      }

      const refusal = await this.runtimeGuard.checkCanDeactivate({
        subscriptionId: context.subscription.id,
        addonId: row.addonId,
        moduleKey,
        userId: context.subscription.userId,
        activeModuleKeys: this.activeModuleKeys(context.activeAddons.filter((candidate) => candidate !== row)),
        phase: 'config-change',
      });

      if (refusal) {
        locked.push({ addonId: row.addonId, code: refusal.code, reason: refusal.message });
      }
    }

    return locked;
  }

  private activeModuleKeys(rows: SubscriptionAddonEntity[], added: AddonEntity[] = []): string[] {
    return [
      ...new Set(
        [...rows.map((row) => moduleKeyOfAddon(row.addon)), ...added.map((addon) => moduleKeyOfAddon(addon))].filter(
          (key): key is string => key !== null,
        ),
      ),
    ];
  }

  /**
   * Runtime guards of the resolved change on the final state: removed module addons (dependents stay? module
   * `canDeactivate`), then added ones (required modules present? module `canActivate`).
   */
  private async assertRuntimeGuards(
    context: ConfigChangeContext,
    addonsToAdd: AddonEntity[],
    addonsToRemove: SubscriptionAddonEntity[],
  ): Promise<void> {
    if (!this.runtimeGuard) {
      return;
    }

    const removing = new Set(addonsToRemove);
    const kept = context.activeAddons.filter((row) => !removing.has(row));
    const finalKeys = this.activeModuleKeys(kept, addonsToAdd);

    for (const row of addonsToRemove) {
      const moduleKey = moduleKeyOfAddon(row.addon);

      if (moduleKey) {
        await this.runtimeGuard.assertCanDeactivate({
          subscriptionId: context.subscription.id,
          addonId: row.addonId,
          moduleKey,
          userId: context.subscription.userId,
          activeModuleKeys: finalKeys,
          phase: 'config-change',
        });
      }
    }

    await this.runtimeGuard.assertSelectionCanActivate({
      addons: addonsToAdd,
      phase: 'config-change',
      alsoActive: finalKeys,
      subscriptionId: context.subscription.id,
      userId: context.subscription.userId,
    });
  }

  /** Cloud servers must finish first-time provisioning before mid-life config changes. */
  private hasIncompleteInitialServerProvisioning(items: SubscriptionItemEntity[]): boolean {
    return items.some((item) => {
      const provider = resolveItemProvider(item)?.trim();

      if (!this.providerCatalogDispatchService.requiresProvisioning(provider)) {
        return false;
      }

      return item.provisioningStatus !== ProvisioningStatus.ACTIVE;
    });
  }

  private async resolveRequest(
    context: ConfigChangeContext,
    dto: ConfigChangeRequestDto,
  ): Promise<ResolvedConfigChange> {
    const eligibility = await this.buildEligibility(context);

    if (!eligibility.canRequestChange) {
      throwConfigChangeBadRequest(
        eligibility.reasonCode ?? CONFIG_CHANGE_ERROR_CODES.NOT_ELIGIBLE,
        eligibility.reason ?? 'Subscription cannot be reconfigured',
      );
    }

    const addAddonIds = this.uniqueIds(dto.addAddonIds);
    const removeAddonIds = this.uniqueIds(dto.removeAddonIds);

    this.assertDisjointAddonSelection(addAddonIds, removeAddonIds);
    this.assertAddonConfigsOnlyForAddedAddons(addAddonIds, dto.addonConfigs);

    const serverType = await this.resolveServerTypeChange(context, dto.serverType);
    // Mandatory child addons of added addons come along (and are implicitly allowed); removing an addon also
    // removes its mandatory children unless something else still requires them.
    const addition = await this.expandAddonsToAdd(context, addAddonIds, removeAddonIds);
    const addonsToAdd = await this.resolveAddonsToAdd(context, addition.addonIds, addition.impliedIds);
    const addonsToRemove = await this.resolveAddonsToRemove(
      context,
      removeAddonIds,
      addonsToAdd.map((addon) => addon.id),
    );

    if (serverType.direction === 'none' && addonsToAdd.length === 0 && addonsToRemove.length === 0) {
      throwConfigChangeBadRequest(
        CONFIG_CHANGE_ERROR_CODES.NOOP,
        'The requested configuration matches the current configuration',
      );
    }

    await this.assertRuntimeGuards(context, addonsToAdd, addonsToRemove);
    assertAddonConfigsValid(addonsToAdd, dto.addonConfigs);

    // The worker applies the stored lists in order: required modules are added first and removed last.
    const sortedAdd = this.runtimeGuard
      ? this.runtimeGuard.sortByDependencies(addonsToAdd, (addon) => moduleKeyOfAddon(addon))
      : addonsToAdd;
    const sortedRemove = this.runtimeGuard
      ? this.runtimeGuard.sortByDependencies(addonsToRemove, (row) => moduleKeyOfAddon(row.addon)).reverse()
      : addonsToRemove;

    return {
      targetServerType: serverType.targetServerType,
      serverTypeDirection: serverType.direction,
      newInfraBaseNet: serverType.newInfraBaseNet,
      addonsToAdd: sortedAdd,
      addonsToRemove: sortedRemove,
      addonConfigs: dto.addonConfigs,
    };
  }

  private async resolveServerTypeChange(
    context: ConfigChangeContext,
    requested: string | undefined,
  ): Promise<{ targetServerType?: string; direction: ServerTypeDirection; newInfraBaseNet?: number }> {
    const targetServerType = requested?.trim();

    if (!targetServerType || targetServerType === context.currentServerType) {
      return { direction: 'none' };
    }

    const detail = context.provider ? this.providerRegistry.getProvider(context.provider) : undefined;

    if (!detail) {
      throwConfigChangeBadRequest(
        CONFIG_CHANGE_ERROR_CODES.SERVER_TYPE_UNSUPPORTED,
        'This subscription does not run on a provider that supports server type changes',
      );
    }

    if (context.plan.allowCustomerServerTypeSelection !== true) {
      throwConfigChangeBadRequest(
        CONFIG_CHANGE_ERROR_CODES.SERVER_TYPE_UNSUPPORTED,
        'This plan does not allow customer server type selection',
      );
    }

    const allowedError = assertServerTypeAllowed(
      targetServerType,
      normalizeAllowedServerTypes(context.plan.allowedServerTypes),
    );

    if (allowedError) {
      throwConfigChangeBadRequest(CONFIG_CHANGE_ERROR_CODES.SERVER_TYPE_UNSUPPORTED, allowedError);
    }

    const config = this.serverConfig(context.items);

    if (allowsAnyServerType(context.plan)) {
      await this.assertServerTypeFits(context, detail.id, config, targetServerType);
    }

    const priceOf = (serverType: string) =>
      this.planPrices.monthlyBase({
        plan: context.plan,
        provider: context.provider,
        region: context.provider ? resolveProvisioningRegion(config, context.provider) : null,
        serverType,
        providerDefaults: context.providerDefaults,
        diskSizeGb: config[DISK_SIZE_CONFIG_KEY],
      });
    const currentPrice = context.currentServerType ? await priceOf(context.currentServerType) : null;
    const newPrice = await priceOf(targetServerType);

    // Fail closed: without both prices the up/down direction (and therefore the
    // provider capability to check) cannot be determined.
    if (currentPrice == null || newPrice == null) {
      throwConfigChangeBadRequest(
        CONFIG_CHANGE_ERROR_CODES.SERVER_TYPE_UNSUPPORTED,
        'Server type pricing is unavailable; the change cannot be evaluated',
      );
    }

    if (newPrice === currentPrice) {
      throwConfigChangeBadRequest(
        CONFIG_CHANGE_ERROR_CODES.SERVER_TYPE_LATERAL_UNSUPPORTED,
        'Lateral server type changes at the same price are not supported',
      );
    }

    const direction: ServerTypeDirection = newPrice > currentPrice ? 'upgrade' : 'downgrade';

    if (direction === 'upgrade' && detail.supportsServerTypeUpgrade !== true) {
      throwConfigChangeBadRequest(
        CONFIG_CHANGE_ERROR_CODES.SERVER_TYPE_UNSUPPORTED,
        'This provider does not support server type upgrades',
      );
    }

    if (direction === 'downgrade' && detail.supportsServerTypeDowngrade !== true) {
      throwConfigChangeBadRequest(
        CONFIG_CHANGE_ERROR_CODES.SERVER_TYPE_UNSUPPORTED,
        'This provider does not support server type downgrades',
      );
    }

    return { targetServerType, direction, newInfraBaseNet: newPrice };
  }

  /** Plans without an allow-list: the type must exist in the region and run the installed system (same processor). */
  private async assertServerTypeFits(
    context: ConfigChangeContext,
    provider: string,
    config: Record<string, unknown>,
    targetServerType: string,
  ): Promise<void> {
    const types = await this.planPrices.serverTypesForPlan(
      context.plan,
      provider,
      resolveProvisioningRegion(config, provider),
      context.providerDefaults,
    );
    const target = types.find((type) => type.id === targetServerType);
    const current = types.find((type) => type.id === context.currentServerType);

    if (!target) {
      throwConfigChangeBadRequest(
        CONFIG_CHANGE_ERROR_CODES.SERVER_TYPE_UNSUPPORTED,
        `serverType "${targetServerType}" is not available for this subscription`,
      );
    }

    if (current?.architecture && target.architecture && current.architecture !== target.architecture) {
      throwConfigChangeBadRequest(
        CONFIG_CHANGE_ERROR_CODES.SERVER_TYPE_UNSUPPORTED,
        'The new server type uses another processor architecture',
      );
    }
  }

  private async expandAddonsToAdd(
    context: ConfigChangeContext,
    addAddonIds: string[],
    removeAddonIds: string[],
  ): Promise<{ addonIds: string[]; impliedIds: string[] }> {
    if (addAddonIds.length === 0) {
      return { addonIds: [], impliedIds: [] };
    }

    const active = new Set(context.activeAddons.map((row) => row.addonId));
    const removing = new Set(removeAddonIds);
    const { childrenOf, addons } = await this.addonChildren.buildChildResolver(addAddonIds);
    const expanded = expandAddonSelection({
      roots: addAddonIds.map((addonId) => ({ addonId, mandatory: false })),
      requestedIds: addAddonIds,
      allowedIds: parsePlanAllowedAddonIds(context.plan.providerConfigDefaults),
      childrenOf,
    });
    const requested = new Set(addAddonIds);
    // Required modules already provided by another active addon of the same module are not added a second time.
    const keptModuleKeys = new Set(
      this.activeModuleKeys(context.activeAddons.filter((row) => !removing.has(row.addonId))),
    );
    const dependencyIds = new Set(
      expanded.addonIds.flatMap((id) =>
        childrenOf(id)
          .filter((link) => link.dependency)
          .map((link) => link.addonId),
      ),
    );
    const providedElsewhere = (id: string): boolean => {
      const moduleKey = moduleKeyOfAddon(addons.get(id));

      return dependencyIds.has(id) && moduleKey !== null && keptModuleKeys.has(moduleKey);
    };
    // Explicitly requested ids keep their validation (already active → error); implied children that are already
    // active or being removed in the same change are skipped (removal then fails as required).
    const addonIds = expanded.addonIds.filter(
      (id) => requested.has(id) || (!active.has(id) && !removing.has(id) && !providedElsewhere(id)),
    );

    return { addonIds, impliedIds: expanded.impliedIds };
  }

  private async resolveAddonsToAdd(
    context: ConfigChangeContext,
    addAddonIds: string[],
    impliedAddonIds: string[] = [],
  ): Promise<AddonEntity[]> {
    if (addAddonIds.length === 0) {
      return [];
    }

    const provider = context.provider;

    if (!provider || !this.addonService.providerSupportsAddons(provider)) {
      throwConfigChangeBadRequest(CONFIG_CHANGE_ERROR_CODES.ADDON_INVALID, 'This provider does not support addons');
    }

    const planAllowed = new Set([...parsePlanAllowedAddonIds(context.plan.providerConfigDefaults), ...impliedAddonIds]);
    const activeAddonIds = new Set(context.activeAddons.map((row) => row.addonId));

    for (const addonId of addAddonIds) {
      if (!planAllowed.has(addonId)) {
        throwConfigChangeBadRequest(
          CONFIG_CHANGE_ERROR_CODES.ADDON_INVALID,
          `Addon ${addonId} is not available on this plan`,
        );
      }

      if (activeAddonIds.has(addonId)) {
        throwConfigChangeBadRequest(
          CONFIG_CHANGE_ERROR_CODES.ADDON_INVALID,
          `Addon ${addonId} is already active on this subscription`,
        );
      }
    }

    const position = new Map(addAddonIds.map((id, index) => [id, index]));
    const addons = (await this.addonsRepository.findByIds(addAddonIds)).sort(
      (a, b) => (position.get(a.id) ?? 0) - (position.get(b.id) ?? 0),
    );

    if (addons.length !== addAddonIds.length) {
      throwConfigChangeBadRequest(
        CONFIG_CHANGE_ERROR_CODES.ADDON_INVALID,
        'One or more selected addons were not found',
      );
    }

    for (const addon of addons) {
      if (!addon.isActive) {
        throwConfigChangeBadRequest(CONFIG_CHANGE_ERROR_CODES.ADDON_INVALID, `Addon "${addon.key}" is not active`);
      }

      if (!isAddonCompatibleWithProvider(addon, provider)) {
        throwConfigChangeBadRequest(
          CONFIG_CHANGE_ERROR_CODES.ADDON_INVALID,
          `Addon "${addon.key}" is not compatible with provider "${provider}"`,
        );
      }

      if (context.currentOsImage && !isOsImageCompatible(context.currentOsImage, addon.compatibleOsImages)) {
        throwConfigChangeBadRequest(
          CONFIG_CHANGE_ERROR_CODES.ADDON_INVALID,
          `Addon "${addon.key}" is not compatible with the server's operating system (${context.currentOsImage})`,
        );
      }
    }

    return addons;
  }

  private async resolveAddonsToRemove(
    context: ConfigChangeContext,
    removeAddonIds: string[],
    addingAddonIds: string[] = [],
  ): Promise<SubscriptionAddonEntity[]> {
    if (removeAddonIds.length === 0) {
      return [];
    }

    const mandatoryIds = new Set(parsePlanMandatoryAddonIds(context.plan.providerConfigDefaults));
    const resolved: SubscriptionAddonEntity[] = [];

    for (const addonId of removeAddonIds) {
      if (mandatoryIds.has(addonId)) {
        throwConfigChangeBadRequest(
          CONFIG_CHANGE_ERROR_CODES.ADDON_INVALID,
          `Addon ${addonId} is mandatory on this plan and cannot be removed`,
        );
      }

      const match = context.activeAddons.find((row) => row.addonId === addonId);

      if (!match) {
        throwConfigChangeBadRequest(
          CONFIG_CHANGE_ERROR_CODES.ADDON_INVALID,
          `Addon ${addonId} is not active on this subscription`,
        );
      }

      resolved.push(match);
    }

    return await this.cascadeAddonRemoval(context, resolved, mandatoryIds, addingAddonIds);
  }

  /**
   * Rejects removing an addon that is still required (plan-mandatory, mandatory child of the provisioning option or
   * of an addon that stays active, required module of an addon that stays active) and adds mandatory children of
   * removed addons that nothing else requires. Required modules (dependency links) are never cascaded.
   */
  private async cascadeAddonRemoval(
    context: ConfigChangeContext,
    requested: SubscriptionAddonEntity[],
    planMandatoryIds: Set<string>,
    addingAddonIds: string[],
  ): Promise<SubscriptionAddonEntity[]> {
    const activeIds = context.activeAddons.map((row) => row.addonId);
    const provisioningLinks = await this.addonChildren.childLinksForSelection(context.provisioning);
    const rootIds = [
      ...planMandatoryIds,
      ...provisioningLinks.filter((link) => link.mandatory).map((link) => link.addonId),
    ];
    const { childrenOf, addons } = await this.addonChildren.buildChildResolver([
      ...activeIds,
      ...addingAddonIds,
      ...rootIds,
    ]);
    const requiredAfter = (removing: Set<string>): Set<string> =>
      collectRequiredAddonIds({
        rootIds,
        keptActiveIds: [...activeIds.filter((id) => !removing.has(id)), ...addingAddonIds],
        childrenOf,
      });
    const removing = new Set(requested.map((row) => row.addonId));
    const required = requiredAfter(removing);

    for (const row of requested) {
      if (required.has(row.addonId)) {
        const dependents = [...activeIds.filter((id) => !removing.has(id)), ...addingAddonIds]
          .filter((id) => childrenOf(id).some((link) => link.mandatory && link.addonId === row.addonId))
          .map(
            (id) => addons.get(id)?.name ?? context.activeAddons.find((r) => r.addonId === id)?.addonNameSnapshot ?? id,
          );
        const name = row.addon?.name ?? row.addonNameSnapshot ?? row.addonId;

        throwConfigChangeBadRequest(
          CONFIG_CHANGE_ERROR_CODES.ADDON_REQUIRED,
          dependents.length > 0
            ? `${name} is required by ${[...new Set(dependents)].join(', ')} and cannot be removed while it stays active`
            : `Addon ${row.addonId} is required by another addon or the provisioning option and cannot be removed`,
        );
      }
    }

    // Cascade: mandatory descendants of removed addons that nothing else requires (repeat for nested children).
    let changed = true;

    while (changed) {
      changed = false;

      const stillRequired = requiredAfter(removing);

      for (const removedId of [...removing]) {
        for (const link of childrenOf(removedId)) {
          // Required modules (dependency links) stay: removing a dependent never removes what it depends on.
          if (
            link.mandatory &&
            !link.dependency &&
            !removing.has(link.addonId) &&
            activeIds.includes(link.addonId) &&
            !stillRequired.has(link.addonId)
          ) {
            removing.add(link.addonId);
            changed = true;
          }
        }
      }
    }

    const requestedIds = new Set(requested.map((row) => row.addonId));
    const cascaded = context.activeAddons.filter((row) => removing.has(row.addonId) && !requestedIds.has(row.addonId));

    return [...requested, ...cascaded];
  }

  private assertDisjointAddonSelection(addAddonIds: string[], removeAddonIds: string[]): void {
    const removing = new Set(removeAddonIds);

    for (const addonId of addAddonIds) {
      if (removing.has(addonId)) {
        throwConfigChangeBadRequest(
          CONFIG_CHANGE_ERROR_CODES.ADDON_INVALID,
          `Addon ${addonId} cannot be added and removed in the same change`,
        );
      }
    }
  }

  private assertAddonConfigsOnlyForAddedAddons(
    addAddonIds: string[],
    addonConfigs: Record<string, Record<string, string>> | undefined,
  ): void {
    if (!addonConfigs) {
      return;
    }

    const adding = new Set(addAddonIds);

    for (const addonId of Object.keys(addonConfigs)) {
      if (!adding.has(addonId)) {
        throwConfigChangeBadRequest(
          CONFIG_CHANGE_ERROR_CODES.ADDON_CONFIG_IMMUTABLE,
          `Configuration of addon ${addonId} cannot be changed; remove and re-add it instead`,
        );
      }
    }
  }

  private async computeAmounts(
    context: ConfigChangeContext,
    resolved: ResolvedConfigChange,
  ): Promise<ConfigChangeAmountsDto> {
    // All amounts are in the subscription currency (frozen addon prices, the plan price from its currency snapshot).
    const currency = normalizeCurrency(context.subscription.currency);
    const currentInfraBaseNet = await resolveSubscriptionBillingBaseOverride(
      context.items,
      planPricingViewFor(context.plan, context.subscription.priceVariant),
      this.providerServerTypesService,
    );
    const currentPlanNet = await this.planPeriodNet(context, currency, currentInfraBaseNet);
    const newPlanNet = await this.planPeriodNet(context, currency, resolved.newInfraBaseNet ?? currentInfraBaseNet);
    const currentAddonsNet = context.activeAddons.reduce((sum, row) => sum + this.parseSnapshotPrice(row), 0);
    let addedAddonsNet = 0;
    let setupNet = 0;
    const now = new Date();
    const addonFirstRates: ConfigChangeAddonFirstRates = { added: [], removed: [] };
    // Added addons use the subscription's frozen basis (explicit price, else EUR × frozen rate); without a frozen rate
    // today's rate is frozen on the change, so provisioning prices them exactly as shown here.
    const addonRate =
      currency !== DEFAULT_CURRENCY && resolved.addonsToAdd.length > 0
        ? await this.requireCurrencyPricing(currency).addonRateFor(
            currency,
            extractSubscriptionCurrencyPricing(context.items),
          )
        : null;

    resolved.addonCurrencyRate = addonRate?.frozen
      ? { currency, rate: addonRate.rate, rateDate: addonRate.rateDate }
      : undefined;

    for (const standardAddon of resolved.addonsToAdd) {
      const addon = addonPricingViewFor(standardAddon, context.subscription.priceVariant);
      const regularNet =
        currency === DEFAULT_CURRENCY
          ? convertAddonPriceToPlanPeriod(addon, context.plan)
          : await this.requireCurrencyPricing(currency).addonPeriodPriceAtRate(
              addon,
              context.plan,
              currency,
              addonRate?.rate ?? null,
            );
      const start = await this.startRates?.addon(addon, context.plan, { currency, rate: addonRate?.rate ?? null });

      addedAddonsNet += regularNet;
      setupNet += start?.setupNet ?? 0;

      if (start?.firstPeriodNet != null) {
        addonFirstRates.added.push({ regularNet, firstNet: start.firstPeriodNet, from: now.toISOString() });
      }
    }

    for (const row of resolved.addonsToRemove) {
      const { regularNet, rate } = addonRatedPrice(context.plan, context.subscription, row);

      if (rate) {
        addonFirstRates.removed.push({ regularNet, firstNet: rate.periodNet, from: rate.from.toISOString() });
      }
    }

    // The first rate moves with the regular price of the new server type.
    const firstPeriodNet =
      context.subscription.firstPeriodNet != null && newPlanNet !== currentPlanNet
        ? Math.max(0, Number(context.subscription.firstPeriodNet) + newPlanNet - currentPlanNet)
        : undefined;
    const removedAddonsNet = resolved.addonsToRemove.reduce((sum, row) => sum + this.parseSnapshotPrice(row), 0);
    const currentPeriodNet = roundCurrencyAmount(currentPlanNet + currentAddonsNet, currency);
    const newPeriodNet = roundCurrencyAmount(
      newPlanNet + currentAddonsNet + addedAddonsNet - removedAddonsNet,
      currency,
    );
    const periodDeltaNet = roundCurrencyAmount(newPeriodNet - currentPeriodNet, currency);
    const { adjustmentNet, periodInvoiced } = await this.chargePeriods.priceChange(
      context.subscription,
      context.plan,
      periodDeltaNet,
      now,
      restorePriceChangeRates(context.plan, addonFirstRates),
    );

    return {
      currency,
      currentPeriodNet,
      newPeriodNet,
      periodDeltaNet,
      immediateAdjustmentNet: roundCurrencyAmount(adjustmentNet, currency),
      periodInvoiced,
      remainingPeriodRatio: this.resolveRemainingPeriodRatio(context.subscription),
      setupNet: roundCurrencyAmount(setupNet, currency),
      addonFirstRates,
      ...(firstPeriodNet !== undefined ? { firstPeriodNet } : {}),
    };
  }

  /** Plan price per period (net) of the subscription in its currency for an EUR infrastructure base. */
  private async planPeriodNet(
    context: ConfigChangeContext,
    currency: string,
    eurBase: number | undefined,
  ): Promise<number> {
    const plan = planPricingViewFor(context.plan, context.subscription.priceVariant);

    if (currency === DEFAULT_CURRENCY) {
      return this.pricingService.calculate(plan, eurBase).totalPrice;
    }

    return await this.requireCurrencyPricing(currency).planPeriodNet({
      currency,
      plan,
      eurBase,
      snapshot: extractSubscriptionCurrencyPricing(context.items),
    });
  }

  private requireCurrencyPricing(currency: string): SubscriptionCurrencyPricingService {
    if (!this.subscriptionCurrencyPricing) {
      throw new BadRequestException(`Subscription prices in ${currency} are not available`);
    }

    return this.subscriptionCurrencyPricing;
  }

  private buildDisclaimer(amounts: ConfigChangeAmountsDto, resolved: ResolvedConfigChange): ConfigChangeDisclaimerDto {
    const notes: string[] = [];

    if (resolved.serverTypeDirection !== 'none') {
      notes.push(
        `Server type ${resolved.serverTypeDirection} to "${resolved.targetServerType}" requires a short reboot.`,
      );
    }

    if (resolved.addonsToAdd.length > 0) {
      notes.push(`${resolved.addonsToAdd.length} addon(s) will be provisioned.`);
    }

    if (resolved.addonsToRemove.length > 0) {
      notes.push(`${resolved.addonsToRemove.length} addon(s) will be removed and stop being billed.`);
    }

    if (amounts.periodInvoiced) {
      if (amounts.immediateAdjustmentNet > 0) {
        notes.push('The prorated difference for the remaining billing period is charged with the next invoice.');
      } else if (amounts.immediateAdjustmentNet < 0) {
        notes.push(
          'The prorated difference for the remaining billing period is credited on the invoice of this period.',
        );
      }
    } else if (amounts.immediateAdjustmentNet < 0) {
      notes.push(
        'This billing period is charged at the new configuration price; a credit on the same invoice covers the time already used at the current price.',
      );
    } else if (amounts.immediateAdjustmentNet > 0) {
      notes.push(
        'This billing period is charged at the new configuration price; the difference for the time already used at the current price is added on the same invoice.',
      );
    } else if (amounts.periodDeltaNet !== 0) {
      notes.push('This billing period is charged at the new configuration price.');
    }

    return {
      kind: amounts.immediateAdjustmentNet > 0 ? 'charge' : amounts.immediateAdjustmentNet < 0 ? 'credit' : 'none',
      effectiveAt: new Date(),
      notes,
    };
  }

  private buildDisclaimerSnapshot(
    amounts: ConfigChangeAmountsDto,
    disclaimer: ConfigChangeDisclaimerDto,
  ): SubscriptionConfigChangeDisclaimerSnapshot {
    return {
      currentPeriodNet: amounts.currentPeriodNet,
      newPeriodNet: amounts.newPeriodNet,
      periodDeltaNet: amounts.periodDeltaNet,
      immediateAdjustmentNet: amounts.immediateAdjustmentNet,
      currency: amounts.currency,
      effectiveAt: disclaimer.effectiveAt.toISOString(),
      notes: disclaimer.notes,
      setupNet: amounts.setupNet,
      addonFirstRates: amounts.addonFirstRates,
      ...(amounts.firstPeriodNet !== undefined ? { firstPeriodNet: amounts.firstPeriodNet } : {}),
    };
  }

  private buildRequestedPayload(resolved: ResolvedConfigChange): SubscriptionConfigChangeRequestedPayload {
    const payload: SubscriptionConfigChangeRequestedPayload = {};

    if (resolved.targetServerType) {
      payload.serverType = resolved.targetServerType;
    }

    if (resolved.addonsToAdd.length > 0) {
      payload.addAddonIds = resolved.addonsToAdd.map((addon) => addon.id);
    }

    if (resolved.addonsToRemove.length > 0) {
      payload.removeAddonIds = resolved.addonsToRemove.map((row) => row.addonId);
    }

    if (resolved.addonConfigs && Object.keys(resolved.addonConfigs).length > 0) {
      payload.addonConfigs = resolved.addonConfigs;
    }

    if (resolved.addonCurrencyRate && resolved.addonsToAdd.length > 0) {
      payload.addonCurrencyRate = resolved.addonCurrencyRate;
    }

    return payload;
  }

  private async loadDiscounts(subscriptionId: string): Promise<ConfigChangeDiscountDto[]> {
    const redemptions = await this.promotionRedemptionsRepository.findActiveBySubscription(subscriptionId);

    return redemptions.map((redemption) => ({
      redemptionId: redemption.id,
      code: redemption.codeSnapshot,
      advantageType: redemption.promotion?.advantageType ?? 'unknown',
      remainingBillingPeriods: redemption.remainingBillingPeriods ?? null,
      remainingAmountNet: redemption.remainingAmountNet != null ? Number(redemption.remainingAmountNet) : null,
    }));
  }

  private resolveRemainingPeriodRatio(subscription: SubscriptionEntity, now: Date = new Date()): number {
    const start = subscription.currentPeriodStart;
    const end = subscription.currentPeriodEnd;

    if (!start || !end || end.getTime() <= start.getTime()) {
      return 0;
    }

    const ratio = (end.getTime() - now.getTime()) / (end.getTime() - start.getTime());

    return Math.min(1, Math.max(0, ratio));
  }

  private parseSnapshotPrice(row: SubscriptionAddonEntity): number {
    const parsed = Number(row.unitPriceSnapshot ?? 0);

    return Number.isFinite(parsed) ? parsed : 0;
  }

  private uniqueIds(values: string[] | undefined): string[] {
    return [
      ...new Set((values ?? []).map((value) => value?.trim()).filter((value): value is string => Boolean(value))),
    ];
  }

  private async releaseSubscriptionClaim(subscriptionId: string): Promise<void> {
    try {
      await this.subscriptionsRepository.compareAndSetStatus(
        subscriptionId,
        SubscriptionStatus.PENDING_CONFIG_CHANGE,
        SubscriptionStatus.ACTIVE,
      );
    } catch (error) {
      this.logger.error(
        `Failed to release config-change claim on subscription ${subscriptionId}: ${(error as Error).message}`,
      );
    }
  }
}
