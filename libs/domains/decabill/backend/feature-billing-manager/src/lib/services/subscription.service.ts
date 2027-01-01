import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { DEFAULT_CURRENCY, normalizeCurrency } from '@forepath/shared/shared/util-currency';
import { BadRequestException, ConflictException, Injectable, Logger, Optional } from '@nestjs/common';

import { isCustomerCloudVariant } from '../cloud-accounts/constants/customer-cloud.constants';
import { CustomerCloudAccountsService } from '../cloud-accounts/services/customer-cloud-accounts.service';
import {
  CustomerCloudCredentialsService,
  resolveItemCredentials,
} from '../cloud-accounts/services/customer-cloud-credentials.service';
import { planPricingViewFor } from '../cloud-accounts/utils/customer-cloud-pricing.utils';
import { PromotionRedemptionContext } from '../constants/promotion.constants';
import { ServiceHostnameDnsService } from '../dns/services/service-hostname-dns.service';
import type { SubscriptionResponseDto } from '../dto/subscription-response.dto';
import type { WithdrawalEligibilityDto, WithdrawalResultDto } from '../dto/withdrawal-policy.dto';
import { BillingEmailPublisher } from '../email/billing-email.publisher';
import { BillingIntervalType, type ServicePlanEntity } from '../entities/service-plan.entity';
import { ProvisioningStatus } from '../entities/subscription-item.entity';
import { SubscriptionEntity, SubscriptionStatus } from '../entities/subscription.entity';
import { BillingNotificationPublisher } from '../notifications/billing-notification.publisher';
import {
  SubscriptionOrderPreparationService,
  type PreparedPlanOrderContext,
} from '../offers/services/subscription-order-preparation.service';
import { BackordersRepository } from '../repositories/backorders.repository';
import { ServicePlansRepository } from '../repositories/service-plans.repository';
import { ServiceTypesRepository } from '../repositories/service-types.repository';
import { SubscriptionItemsRepository } from '../repositories/subscription-items.repository';
import { SubscriptionNumberSequencesRepository } from '../repositories/subscription-number-sequences.repository';
import { SubscriptionsRepository } from '../repositories/subscriptions.repository';
import { mapSubscriptionToSearchDocument } from '../search/billing-search-document.mapper';
import { BillingSearchIndexService } from '../search/billing-search-index.service';
import { type DeliveryAddressSnapshot, OrderHandling } from '../shop/constants/shop.constants';
import { describeShortages } from '../shop/services/inventory-reservation.service';
import { SubscriptionShopService } from '../shop/services/subscription-shop.service';
import { CustomerTrustScoreService } from '../trust-score/customer-trust-score.service';
import { assertAddonConfigsValid } from '../utils/addon-config.utils';
import { convertAddonPriceToPlanPeriod } from '../utils/addon-pricing.util';
import {
  type CustomerReferenceSnapshot,
  pickCustomerReferences,
  toCustomerReferencesPayload,
} from '../utils/customer-reference.utils';
import { subscriptionFirstRate } from '../utils/first-rate.util';
import { OS_IMAGE_CONFIG_KEY, resolveProvisioningOsImageConfig } from '../utils/os-image.utils';
import { subscriptionPlan } from '../utils/plan-commercial-pricing.utils';
import { resolvePlanTaxCategory } from '../utils/plan-tax.utils';
import { fallbackServerTypeOf } from '../utils/provider-defaults.utils';
import { resolveProviderInfrastructureConfig } from '../utils/provider-infrastructure-config.utils';
import { mirrorGeographyInConfig, resolveProvisioningRegion } from '../utils/provider-location.utils';
import { resolveItemProvider } from '../utils/provider-selection.utils';
import { normalizeProvisioningService } from '../utils/scripts/script-dispatch.utils';
import {
  buildBackorderRequestedConfigSnapshot,
  ignoreProviderPriceUnavailable,
  resolvePeriodTotalPrice,
} from '../utils/server-type-billing.utils';
import { isDomainProvider, serviceKindOf } from '../utils/service-kind.utils';
import { generateSshKeyPair } from '../utils/ssh-key.utils';
import { mapSubscriptionItemToResponse } from '../utils/subscription-item-response.utils';
import { resolvePeriodTotalPriceInCurrency } from '../utils/subscription-period-price-display.util';

import { AddonLifecycleService } from './addon-lifecycle.service';
import { AddonOrderingService } from './addon-ordering.service';
import { AddonService } from './addon.service';
import { AvailabilityService } from './availability.service';
import { BackorderService } from './backorder.service';
import { BillingScheduleService, scheduleColumns } from './billing-schedule.service';
import { CancellationPolicyService } from './cancellation-policy.service';
import { CustomerCurrencyService } from './customer-currency.service';
import { CustomerProfilesService } from './customer-profiles.service';
import { HostnameReservationService } from './hostname-reservation.service';
import { IntegratedScriptCatalogService } from './integrated-script-catalog.service';
import { IntegratedStackRegistryService } from './integrated-stack-registry.service';
import { InvoiceTaxContextService } from './invoice-tax-context.service';
import { MeterBillingService } from './meter-billing.service';
import { PricingService } from './pricing.service';
import { PromotionRedemptionService } from './promotion-redemption.service';
import { ProviderCatalogDispatchService } from './provider-catalog-dispatch.service';
import { ProviderRegistryService } from './provider-registry.service';
import { ProviderServerTypesService } from './provider-server-types.service';
import { ProvisioningDispatchService } from './provisioning-dispatch.service';
import { ScriptDeliveryService } from './script-delivery.service';
import { ScriptDispatchService } from './script-dispatch.service';
import { ScriptService } from './script.service';
import { SshExecutorService } from './ssh-executor.service';
import { type OrderStartRates, StartRatesService, subscriptionStartRateColumns } from './start-rates.service';
import { SubscriptionBackorderedException } from './subscription-backordered.exception';
import { SubscriptionCurrencyPricingService } from './subscription-currency-pricing.service';
import { SubscriptionPeriodChargeService } from './subscription-period-charge.service';
import { SubscriptionSetupFeeService } from './subscription-setup-fee.service';
import { TaxCalculationService } from './tax-calculation.service';
import { WithdrawalPolicyService } from './withdrawal-policy.service';
import { WithdrawalRefundService } from './withdrawal-refund.service';

const PROVISIONING_SSH_USER = 'root';
const PROVISIONING_SSH_PORT = 22;
/** Lightweight auth probe; success means cloud-init at least installed our key and sshd accepts it. */
const PROVISIONING_SSH_PROBE_COMMAND = 'true';
const PROVISIONING_SSH_PROBE_TIMEOUT_MS = 15_000;
const PROVISIONING_SSH_RETRY_INTERVAL_MS = 30_000;
const PROVISIONING_SSH_RETRY_WINDOW_MS = 5 * 60_000;

@Injectable()
export class SubscriptionService {
  private readonly logger = new Logger(SubscriptionService.name);

  constructor(
    private readonly servicePlansRepository: ServicePlansRepository,
    private readonly serviceTypesRepository: ServiceTypesRepository,
    private readonly subscriptionsRepository: SubscriptionsRepository,
    private readonly subscriptionNumberSequencesRepository: SubscriptionNumberSequencesRepository,
    private readonly subscriptionItemsRepository: SubscriptionItemsRepository,
    private readonly billingScheduleService: BillingScheduleService,
    private readonly cancellationPolicyService: CancellationPolicyService,
    private readonly backorderService: BackorderService,
    private readonly availabilityService: AvailabilityService,
    private readonly provisioningDispatchService: ProvisioningDispatchService,
    private readonly providerCatalogDispatchService: ProviderCatalogDispatchService,
    private readonly hostnameReservationService: HostnameReservationService,
    private readonly serviceHostnameDnsService: ServiceHostnameDnsService,
    private readonly customerProfilesService: CustomerProfilesService,
    private readonly scriptService: ScriptService,
    private readonly addonService: AddonService,
    private readonly addonLifecycleService: AddonLifecycleService,
    private readonly providerServerTypesService: ProviderServerTypesService,
    private readonly pricingService: PricingService,
    private readonly taxCalculationService: TaxCalculationService,
    private readonly invoiceTaxContextService: InvoiceTaxContextService,
    private readonly withdrawalPolicyService: WithdrawalPolicyService,
    private readonly withdrawalRefundService: WithdrawalRefundService,
    private readonly backordersRepository: BackordersRepository,
    private readonly promotionRedemptionService: PromotionRedemptionService,
    private readonly billingNotificationPublisher: BillingNotificationPublisher,
    private readonly billingEmailPublisher: BillingEmailPublisher,
    private readonly customerTrustScoreService: CustomerTrustScoreService,
    private readonly subscriptionPeriodChargeService: SubscriptionPeriodChargeService,
    private readonly sshExecutor: SshExecutorService,
    private readonly meterBillingService: MeterBillingService,
    private readonly billingSearchIndexService: BillingSearchIndexService,
    private readonly scriptDispatchService: ScriptDispatchService,
    private readonly providerRegistry: ProviderRegistryService,
    private readonly subscriptionOrderPreparationService: SubscriptionOrderPreparationService,
    @Optional() private readonly customerCurrencyService?: CustomerCurrencyService,
    @Optional() private readonly subscriptionCurrencyPricing?: SubscriptionCurrencyPricingService,
    @Optional() private readonly subscriptionShop?: SubscriptionShopService,
    @Optional() private readonly scriptDeliveryService?: ScriptDeliveryService,
    @Optional() private readonly integratedStackRegistry?: IntegratedStackRegistryService,
    @Optional() private readonly integratedScriptCatalog?: IntegratedScriptCatalogService,
    @Optional() private readonly cloudCredentials?: CustomerCloudCredentialsService,
    @Optional() private readonly cloudAccounts?: CustomerCloudAccountsService,
    @Optional() private readonly startRates?: StartRatesService,
    @Optional() private readonly setupFees?: SubscriptionSetupFeeService,
    @Optional() private readonly ordering?: AddonOrderingService,
  ) {}

  async isDomainPlan(planId: string): Promise<boolean> {
    return serviceKindOf((await this.servicePlansRepository.findByIdOrThrow(planId)).serviceType) === 'domain';
  }

  async createSubscription(
    userId: string,
    planId: string,
    requestedConfig?: Record<string, unknown>,
    autoBackorder = false,
    promotionCode?: string,
    promotionBenefitStartsAt?: string,
    addonIds?: string[],
    addonConfigs?: Record<string, Record<string, string>>,
    deliveryAddressId?: string | null,
    customerReferences?: CustomerReferenceSnapshot | null,
  ) {
    const prepared = await this.subscriptionOrderPreparationService.prepareForUser(
      userId,
      {
        planId,
        requestedConfig,
        addonIds,
        addonConfigs,
        autoBackorder,
        promotionCode,
        promotionBenefitStartsAt,
      },
      { throwOnUnavailable: !autoBackorder },
    );
    const plan = prepared.plan;

    if (plan.billingIntervalType === BillingIntervalType.ONCE && prepared.selectedAddons.length > 0) {
      throw new BadRequestException('One-time plans cannot be ordered with add-ons');
    }

    const orderOptions = {
      autoBackorder,
      promotionCode,
      promotionBenefitStartsAt,
      awaitConfirmation: plan.orderHandling === OrderHandling.CONFIRMATION,
      customerReferences: pickCustomerReferences(customerReferences),
    };

    if (orderOptions.awaitConfirmation) {
      // Fast fail; checked again under the reservation lock, where the count and the insert are atomic.
      await this.subscriptionShop?.assertMayAwaitConfirmation(userId);
    }

    if (!this.subscriptionShop?.shipsGoods(plan)) {
      const shopService = this.subscriptionShop;

      if (orderOptions.awaitConfirmation && shopService) {
        return await shopService.withReservationLock(async () => {
          await shopService.assertMayAwaitConfirmation(userId);

          return this.createSubscriptionFromPrepared(userId, prepared, orderOptions);
        });
      }

      return this.createSubscriptionFromPrepared(userId, prepared, orderOptions);
    }

    // The plan ships goods: a delivery address is required and the articles must be in stock (above minimum stock).
    // Check and the reserving write (pending confirmation / activation requests) run under the reservation lock.
    const shop = this.subscriptionShop;
    const deliveryAddress = await shop.resolveDeliveryAddress(userId, deliveryAddressId);

    await shop.assertShippable(userId, plan, deliveryAddress);

    return await shop.withReservationLock(async () => {
      if (orderOptions.awaitConfirmation) {
        await shop.assertMayAwaitConfirmation(userId);
      }

      const shortages = await shop.shortages(plan);

      if (shortages.length > 0) {
        const reason = describeShortages(shortages);
        // A customer's own cloud account is never backordered (the backorder would provision on the platform).
        const backorderable =
          autoBackorder &&
          !prepared.customerCloudAccountId &&
          !isCustomerCloudVariant(prepared.priceVariant) &&
          plan.serviceTypeId !== null &&
          !orderOptions.awaitConfirmation &&
          shortages.every((shortage) => shortage.allowBackorders);

        if (!backorderable) {
          throw new ConflictException(reason);
        }

        const backorder = await this.backorderService.create({
          userId,
          serviceTypeId: plan.serviceTypeId!,
          planId: plan.id,
          requestedConfigSnapshot: buildBackorderRequestedConfigSnapshot(
            prepared.sanitizedRequested,
            prepared.effectiveConfig,
          ),
          providerErrors: { reason, stock: true },
          preferredAlternatives: {},
          deliveryAddress,
          customerReferences: orderOptions.customerReferences,
        });

        throw new SubscriptionBackorderedException(reason, backorder.id);
      }

      return this.createSubscriptionFromPrepared(userId, prepared, { ...orderOptions, deliveryAddress });
    });
  }

  async createSubscriptionFromPrepared(
    userId: string,
    prepared: PreparedPlanOrderContext,
    options?: {
      autoBackorder?: boolean;
      promotionCode?: string;
      promotionBenefitStartsAt?: string;
      /** Billing currency of the subscription (default: the customer's billing currency). */
      currency?: string;
      /**
       * Negotiated price per billing period (net, in `currency`, incl. addons), e.g. an accepted offer line in a
       * currency other than EUR. Ignored for EUR (EUR subscriptions always bill the catalog price).
       */
      fixedPeriodNet?: number;
      /** Setup fees and first rates of an accepted offer line, in `currency` (default: today's). */
      fixedStartRates?: OrderStartRates;
      /** Plan with confirmation handling ordered by the customer: wait in `pending_confirmation`. */
      awaitConfirmation?: boolean;
      /** Where the plan's articles ship to (default: the customer's default delivery address, if any). */
      deliveryAddress?: DeliveryAddressSnapshot | null;
      /** The customer's references of the order (checkout / accepted offer); used by the subscription's invoices. */
      customerReferences?: CustomerReferenceSnapshot | null;
    },
  ): Promise<SubscriptionEntity> {
    const customerReferences = pickCustomerReferences(options?.customerReferences);
    // A customer's own cloud account has no platform capacity to wait for: never backordered.
    const autoBackorder = prepared.customerCloudAccountId ? false : (options?.autoBackorder ?? false);
    const awaitConfirmation = options?.awaitConfirmation === true;
    const deliveryAddress = await this.resolveSubscriptionDeliveryAddress(userId, prepared.plan, options);
    const promotionCode = options?.promotionCode;
    const promotionBenefitStartsAt = options?.promotionBenefitStartsAt;
    const currency = await this.resolveOrderCurrency(userId, options?.currency);

    if (prepared.billingOnly) {
      return this.createSubscriptionWithoutServiceType(userId, prepared, promotionCode, promotionBenefitStartsAt, {
        currency,
        fixedPeriodNet: options?.fixedPeriodNet,
        fixedStartRates: options?.fixedStartRates,
        awaitConfirmation,
        deliveryAddress,
        customerReferences,
      });
    }

    if (prepared.availability && !prepared.availability.isAvailable) {
      const reason = prepared.availability.reason || 'Configuration not available';

      if (autoBackorder) {
        const backorder = await this.backorderService.create({
          userId,
          serviceTypeId: prepared.plan.serviceTypeId!,
          planId: prepared.plan.id,
          requestedConfigSnapshot: buildBackorderRequestedConfigSnapshot(
            prepared.sanitizedRequested,
            prepared.effectiveConfig,
          ),
          providerErrors: { reason: prepared.availability.reason },
          preferredAlternatives: prepared.availability.alternatives ?? {},
          deliveryAddress: options?.deliveryAddress ?? null,
          customerReferences,
        });

        throw new SubscriptionBackorderedException(reason, backorder.id);
      }

      throw new BadRequestException(reason);
    }

    // Pricing views of the order's price set (customer cloud prices when the service runs in the customer's account).
    const plan = prepared.pricingPlan ?? prepared.plan;
    const selectedAddons = prepared.pricingAddons ?? prepared.selectedAddons;
    const filteredAddonConfigs = prepared.addonConfigs;

    // Refused before anything is written: a missing add-on setting must not leave a subscription behind.
    assertAddonConfigsValid(selectedAddons, filteredAddonConfigs, { complete: true });

    // Priced before anything is written: a missing exchange rate rejects the order (400) without side effects.
    const currencyPricing = await this.prepareCurrencyPricing(
      plan,
      currency,
      prepared.effectiveConfig,
      selectedAddons,
      options?.fixedPeriodNet,
    );
    const effectiveConfig = currencyPricing.configSnapshot;
    const startRates = await this.startRates?.order({ plan, currency, configSnapshot: effectiveConfig });
    const schedule = this.billingScheduleService.calculateSchedule(
      plan.billingIntervalType as BillingIntervalType,
      plan.billingIntervalValue,
      plan.billingDayOfMonth,
    );
    const allocatedNumber = await this.subscriptionNumberSequencesRepository.nextSubscriptionNumber();
    const subscription = await this.subscriptionsRepository.create({
      userId,
      planId: plan.id,
      number: allocatedNumber.number,
      numberScope: allocatedNumber.numberScope,
      status: awaitConfirmation ? SubscriptionStatus.PENDING_CONFIRMATION : SubscriptionStatus.ACTIVE,
      autoBackorder,
      ...scheduleColumns(schedule),
      deliveryAddress,
      ...customerReferences,
      ...(currency !== DEFAULT_CURRENCY ? { currency } : {}),
      ...(prepared.priceVariant ? { priceVariant: prepared.priceVariant } : {}),
      ...subscriptionStartRateColumns(options?.fixedStartRates?.plan ?? startRates),
    });
    // The order is recorded synchronously with the item left pending; the actual server
    // provisioning is handed to the provisioning queue (see provisionSubscriptionItem),
    // mirroring the deferred teardown/withdrawal flows.
    const orderedProvider = typeof effectiveConfig['provider'] === 'string' ? effectiveConfig['provider'] : null;
    const ordering = this.ordering?.forProvider(orderedProvider);
    const item = await this.subscriptionItemsRepository.create({
      subscriptionId: subscription.id,
      serviceTypeId: plan.serviceTypeId,
      configSnapshot: ordering ? omitKeys(effectiveConfig, ordering.secretConfigKeys) : effectiveConfig,
      customerCloudAccountId: prepared.customerCloudAccountId ?? null,
    });

    if (ordering && orderedProvider) {
      try {
        const { displayName } = await ordering.reserve({
          userId,
          subscriptionId: subscription.id,
          itemId: item.id,
          provider: orderedProvider,
          customerCloudAccountId: prepared.customerCloudAccountId ?? null,
          config: effectiveConfig,
        });

        await this.subscriptionItemsRepository.updateDisplayName(item.id, displayName);
      } catch (error) {
        await this.subscriptionsRepository.delete(subscription.id);
        throw error;
      }
    }

    const addonRows = await this.addonLifecycleService.createPendingSubscriptionAddons({
      subscriptionId: subscription.id,
      addons: selectedAddons,
      plan,
      addonConfigs: filteredAddonConfigs,
      ...(currency !== DEFAULT_CURRENCY ? { currency } : {}),
      ...(options?.fixedStartRates ? { fixedStartRates: options.fixedStartRates.addons } : {}),
    });

    if (promotionCode?.trim()) {
      try {
        await this.promotionRedemptionService.redeem(
          userId,
          promotionCode.trim(),
          subscription.id,
          PromotionRedemptionContext.NEW,
          { benefitStartsAt: promotionBenefitStartsAt },
        );
      } catch (error) {
        await this.subscriptionsRepository.delete(subscription.id);
        throw error;
      }
    }

    // Reload so relations and any DB-side defaults are fully populated on the returned entity.
    const created = await this.subscriptionsRepository.findByIdOrThrow(subscription.id);

    await this.afterSubscriptionCreated(created, plan, schedule, awaitConfirmation);

    // Addon prices in the subscription currency: the frozen row prices (EUR: the EUR base price as before).
    const addonRowPrices = new Map((addonRows ?? []).map((row) => [row.addonId, Number(row.unitPriceSnapshot ?? 0)]));
    const addonSummaries = selectedAddons.map((addon) => ({
      id: addon.id,
      key: addon.key,
      name: addon.name,
      periodPrice:
        currency === DEFAULT_CURRENCY
          ? convertAddonPriceToPlanPeriod(addon, plan)
          : (addonRowPrices.get(addon.id) ?? 0),
    }));

    this.billingNotificationPublisher.publishSubscription('subscription.created', created, plan, {
      addons: addonSummaries,
    });
    this.indexSubscription(created, plan.name);
    await this.billingEmailPublisher.publishSubscriptionCreated(created, plan.name, {
      billInAdvance: plan.billInAdvance === true,
      addons: addonSummaries.map((addon) => ({ name: addon.name, periodPrice: addon.periodPrice })),
      startPrices: await this.confirmationStartPrices(created, prepared.plan),
    });
    this.customerTrustScoreService.triggerRecomputeForUser(created.userId);

    return created;
  }

  /**
   * Billing-only plans with no service type: no cloud config, availability, or provisioning.
   * Creates the subscription and an immediately active item with null serviceTypeId.
   */
  private async createSubscriptionWithoutServiceType(
    userId: string,
    prepared: PreparedPlanOrderContext,
    promotionCode?: string,
    promotionBenefitStartsAt?: string,
    pricing: {
      currency: string;
      fixedPeriodNet?: number;
      fixedStartRates?: OrderStartRates;
      awaitConfirmation?: boolean;
      deliveryAddress?: DeliveryAddressSnapshot | null;
      customerReferences?: CustomerReferenceSnapshot | null;
    } = { currency: DEFAULT_CURRENCY },
  ) {
    const plan = prepared.plan;
    const { currency } = pricing;
    const awaitConfirmation = pricing.awaitConfirmation === true;
    const currencyPricing = await this.prepareCurrencyPricing(plan, currency, {}, [], pricing.fixedPeriodNet);
    const startRates =
      pricing.fixedStartRates?.plan ?? (await this.startRates?.order({ plan, currency, configSnapshot: {} }));
    const schedule = this.billingScheduleService.calculateSchedule(
      plan.billingIntervalType as BillingIntervalType,
      plan.billingIntervalValue,
      plan.billingDayOfMonth,
    );
    const allocatedNumber = await this.subscriptionNumberSequencesRepository.nextSubscriptionNumber();
    const subscription = await this.subscriptionsRepository.create({
      userId,
      planId: plan.id,
      number: allocatedNumber.number,
      numberScope: allocatedNumber.numberScope,
      status: awaitConfirmation ? SubscriptionStatus.PENDING_CONFIRMATION : SubscriptionStatus.ACTIVE,
      autoBackorder: false,
      ...scheduleColumns(schedule),
      deliveryAddress: pricing.deliveryAddress ?? null,
      ...pickCustomerReferences(pricing.customerReferences),
      ...(currency !== DEFAULT_CURRENCY ? { currency } : {}),
      ...subscriptionStartRateColumns(startRates),
    });
    const item = await this.subscriptionItemsRepository.create({
      subscriptionId: subscription.id,
      serviceTypeId: null,
      configSnapshot: currencyPricing.configSnapshot,
    });

    // Nothing to provision: the item is active right away, or once an administrator confirms the order (the
    // withdrawal period starts with the active service, never while the order waits).
    if (!awaitConfirmation) {
      await this.subscriptionItemsRepository.updateProvisioningStatus(item.id, 'active');
    }

    if (promotionCode?.trim()) {
      try {
        await this.promotionRedemptionService.redeem(
          userId,
          promotionCode.trim(),
          subscription.id,
          PromotionRedemptionContext.NEW,
          { benefitStartsAt: promotionBenefitStartsAt },
        );
      } catch (error) {
        await this.subscriptionsRepository.delete(subscription.id);
        throw error;
      }
    }

    const created = await this.subscriptionsRepository.findByIdOrThrow(subscription.id);

    await this.afterSubscriptionCreated(created, plan, schedule, awaitConfirmation);

    this.billingNotificationPublisher.publishSubscription('subscription.created', created, plan, {
      addons: [],
    });
    this.indexSubscription(created, plan.name);
    await this.billingEmailPublisher.publishSubscriptionCreated(created, plan.name, {
      billInAdvance: plan.billInAdvance === true,
      addons: [],
      startPrices: await this.confirmationStartPrices(created, plan),
    });
    this.customerTrustScoreService.triggerRecomputeForUser(created.userId);

    return created;
  }

  /**
   * After the subscription row exists: the advance charge and the one-time / lending article requests run for active
   * subscriptions only; a subscription waiting for confirmation gets them when an administrator confirms it.
   */
  private async afterSubscriptionCreated(
    created: SubscriptionEntity,
    plan: ServicePlanEntity,
    schedule: ReturnType<BillingScheduleService['calculateSchedule']>,
    awaitConfirmation: boolean,
  ): Promise<void> {
    if (awaitConfirmation) {
      this.billingNotificationPublisher.publishSubscription('subscription.confirmation_pending', created, plan);

      return;
    }

    if (plan.billInAdvance === true || schedule.oneTime) {
      await this.subscriptionPeriodChargeService.recordOpenPositionForPeriod(
        created,
        plan,
        schedule.oneTime ? new Date() : schedule.currentPeriodEnd,
        schedule.currentPeriodStart,
        schedule.currentPeriodEnd,
      );
    }

    await this.setupFees?.record(created);
    await this.subscriptionShop?.onActivated(created, plan);
  }

  /** Delivery address of a new subscription of a plan that ships goods (given, else the customer's default). */
  private async resolveSubscriptionDeliveryAddress(
    userId: string,
    plan: ServicePlanEntity,
    options?: { deliveryAddress?: DeliveryAddressSnapshot | null },
  ): Promise<DeliveryAddressSnapshot | null> {
    if (options?.deliveryAddress) {
      return options.deliveryAddress;
    }

    if (!this.subscriptionShop?.shipsGoods(plan)) {
      return null;
    }

    return await this.subscriptionShop.defaultDeliveryAddress(userId);
  }

  /** Billing currency of a new subscription: the given one, else the customer's billing currency (EUR default). */
  private async resolveOrderCurrency(userId: string, requested?: string): Promise<string> {
    if (requested?.trim()) {
      return normalizeCurrency(requested);
    }

    return normalizeCurrency(await this.customerCurrencyService?.resolve(userId));
  }

  /**
   * Item config snapshot of a new subscription with its currency pricing frozen (EUR: the config unchanged).
   *
   * @throws CurrencyPriceUnavailableException (400) when the price needs an exchange rate and none exists.
   */
  private async prepareCurrencyPricing(
    plan: ServicePlanEntity,
    currency: string,
    configSnapshot: Record<string, unknown>,
    addons: PreparedPlanOrderContext['selectedAddons'],
    fixedPeriodNet?: number,
  ): Promise<{ configSnapshot: Record<string, unknown> }> {
    if (currency === DEFAULT_CURRENCY) {
      return { configSnapshot };
    }

    if (!this.subscriptionCurrencyPricing) {
      throw new BadRequestException(`Subscriptions in ${currency} are not available`);
    }

    return await this.subscriptionCurrencyPricing.prepareOrderConfig({
      plan,
      currency,
      configSnapshot,
      addons,
      fixedPeriodNet,
    });
  }

  /** Image for provision(); records the default image on items that were ordered without one. */
  private async resolveProvisioningOsImage(
    itemId: string,
    provider: string,
    effectiveConfig: Record<string, unknown>,
  ): Promise<{ osImage?: string; osImageProviderRef?: string }> {
    const osImageConfig = resolveProvisioningOsImageConfig(
      effectiveConfig,
      this.providerCatalogDispatchService.supportsOsImageSelection(provider),
    );

    if (osImageConfig.osImage && effectiveConfig[OS_IMAGE_CONFIG_KEY] !== osImageConfig.osImage) {
      const current = await this.subscriptionItemsRepository.findByIdWithRelations(itemId);

      if (current?.configSnapshot) {
        await this.subscriptionItemsRepository.updateConfigSnapshot(itemId, {
          ...current.configSnapshot,
          [OS_IMAGE_CONFIG_KEY]: osImageConfig.osImage,
        });
      }

      effectiveConfig[OS_IMAGE_CONFIG_KEY] = osImageConfig.osImage;
    }

    return osImageConfig;
  }

  /**
   * Provisions the server for a pending subscription item. Invoked asynchronously by the
   * provisioning coordinator/unit jobs. Idempotent and self-guarding: it skips items that are
   * no longer pending, already have a provider reference, or whose subscription is not active.
   * On failure it rolls back the half-created order (and optionally backorders) when no server
   * was created, or marks the item failed when a server already exists.
   */
  async provisionSubscriptionItem(itemId: string): Promise<void> {
    const item = await this.subscriptionItemsRepository.findByIdWithRelations(itemId);

    if (!item) {
      this.logger.warn(`Provisioning skipped; subscription item ${itemId} not found`);

      return;
    }

    if (item.provisioningStatus !== ProvisioningStatus.PENDING || item.providerReference) {
      this.logger.log(`Skipping provisioning for item ${itemId}; status is ${item.provisioningStatus}`);

      return;
    }

    const subscription = item.subscription;
    const provider = resolveItemProvider(item);

    if (!subscription || subscription.status !== SubscriptionStatus.ACTIVE) {
      this.logger.log(`Skipping provisioning for item ${itemId}; subscription is not active`);

      return;
    }

    if (provider && isDomainProvider(provider)) {
      // Delivered by its add-on module, which reports when it is ready or failed (service lifecycle events).
      await this.subscriptionItemsRepository.updateProviderReference(
        itemId,
        String(item.configSnapshot?.['domain'] ?? item.id),
      );
      await this.addonLifecycleService.activateAfterProvisioning({
        subscription,
        plan: await this.servicePlansRepository.findByIdOrThrow(subscription.planId),
        item: (await this.subscriptionItemsRepository.findByIdWithRelations(itemId)) ?? item,
        provider,
      });

      return;
    }

    if (!provider || !this.providerCatalogDispatchService.requiresProvisioning(provider)) {
      // Nothing to provision for non-server providers; treat the item as fulfilled.
      await this.subscriptionItemsRepository.updateProvisioningStatus(itemId, 'active');

      return;
    }

    const effectiveConfig: Record<string, unknown> = { ...(item.configSnapshot ?? {}) };
    const region = resolveProvisioningRegion(effectiveConfig, provider);

    mirrorGeographyInConfig(effectiveConfig, region);

    if (!effectiveConfig.serverType) {
      effectiveConfig.serverType = fallbackServerTypeOf(provider);
    }

    const serverType = effectiveConfig.serverType as string;
    const service = normalizeProvisioningService(effectiveConfig.service as string | undefined);
    let customTemplate;
    let resolvedCustomEnv: Record<string, string> | undefined;

    if (service === 'custom') {
      const scriptId = (effectiveConfig.scriptId as string | undefined)?.trim();

      if (scriptId) {
        customTemplate = await this.scriptService.findByIdForProvisioning(scriptId);
        resolvedCustomEnv = effectiveConfig.env as Record<string, string> | undefined;
      }
    }

    let hostname: string | null = null;
    let provisionedServerId: string | undefined;
    const credentials = await resolveItemCredentials(this.cloudCredentials, item, provider);

    try {
      hostname = await this.hostnameReservationService.reserveHostname(itemId);
      const dnsTarget = await this.serviceHostnameDnsService.resolveTarget();

      await this.serviceHostnameDnsService.assignTarget(itemId, dnsTarget);
      const { publicKey, privateKey } = generateSshKeyPair();

      await this.subscriptionItemsRepository.updateSshPrivateKey(itemId, privateKey);
      effectiveConfig.sshPublicKey = publicKey;
      const baseDomain = dnsTarget.baseDomain;
      let userData = this.scriptDispatchService.buildUserData({
        service: effectiveConfig.service as string | undefined,
        effectiveConfig,
        hostname,
        baseDomain,
        customTemplate,
        resolvedCustomEnv,
      });
      const subscriptionAddons = await this.addonLifecycleService.listForSubscription(subscription.id);
      const scripts = this.addonLifecycleService.collectInterpolatedScripts(subscriptionAddons);

      userData = this.addonLifecycleService.appendScriptsToUserData(userData, scripts);
      // Compatible providers get a small bootstrap stub fetching the full script; all others keep it inline.
      userData =
        (await this.scriptDeliveryService?.prepareUserData({ provider, subscriptionItemId: itemId, userData })) ??
        userData;

      const osImageConfig = await this.resolveProvisioningOsImage(itemId, provider, effectiveConfig);
      const provisioned = await this.provisioningDispatchService.provision(
        provider,
        {
          name: hostname,
          serverType,
          location: region,
          ...resolveProviderInfrastructureConfig(effectiveConfig),
          userData,
          // Providers that support it also register the key at creation (no root password is issued).
          sshPublicKey: publicKey,
          ...osImageConfig,
          // Known minutes before the server is ready: an interrupted run leaves a server that can still be removed.
          onServerId: async (serverId: string) => {
            await this.subscriptionItemsRepository.updateProviderReference(itemId, serverId);
          },
        },
        credentials,
      );

      provisionedServerId = provisioned?.serverId;

      if (provisioned?.serverId) {
        await this.subscriptionItemsRepository.updateProviderReference(itemId, provisioned.serverId);
        const serverInfo = await this.provisioningDispatchService.getServerInfo(
          provider,
          provisioned.serverId,
          credentials,
        );
        const publicIp = await this.provisioningDispatchService.ensurePublicIpForDns(
          provider,
          provisioned.serverId,
          serverInfo,
          credentials,
        );

        // Persist the server info right away: add-ons (Container Manager, metrics scripts) reach the host through its
        // public IP and must not wait for the first visit of the service details page.
        if (serverInfo || publicIp) {
          try {
            await this.subscriptionItemsRepository.updateServerInfoSnapshot(itemId, {
              serverId: serverInfo?.serverId ?? provisioned.serverId,
              name: serverInfo?.name,
              publicIp: publicIp ?? serverInfo?.publicIp,
              privateIp: serverInfo?.privateIp,
              ...(serverInfo?.isPrivateNetworkIsolated ? { isPrivateNetworkIsolated: true } : {}),
              status: serverInfo?.status,
              metadata: { ...(serverInfo?.metadata ?? {}), provider },
            });
          } catch (snapshotError) {
            this.logger.warn(
              `Server info snapshot of item ${itemId} could not be saved: ${(snapshotError as Error).message}`,
            );
          }
        }

        if (publicIp?.trim()) {
          try {
            await this.waitForProvisionedSshAccess(publicIp.trim(), privateKey, itemId);
          } catch (sshError) {
            this.logger.warn(
              `SSH readiness check failed for ${hostname} (${publicIp}); continuing provisioning: ${(sshError as Error).message}`,
            );
          }
        } else {
          this.logger.warn(
            `Provisioned server ${provisioned.serverId} has no public IP yet; skipping SSH readiness check`,
          );
        }

        await this.subscriptionItemsRepository.updateProvisioningStatus(itemId, 'active');

        if (publicIp) {
          try {
            await this.serviceHostnameDnsService.createHostnameRecord(itemId, hostname, publicIp, dnsTarget);
          } catch (dnsError) {
            this.logger.warn(
              `DNS record creation failed for ${hostname}, server provisioned with IP ${publicIp}: ${(dnsError as Error).message}`,
            );
          }
        }

        const plan = await this.servicePlansRepository.findByIdOrThrow(subscription.planId);
        const refreshedItem = await this.subscriptionItemsRepository.findByIdWithRelations(itemId);

        this.billingNotificationPublisher.publishSubscriptionProvisioned({
          subscription,
          plan,
          itemId,
          hostname,
          service: typeof effectiveConfig.service === 'string' ? effectiveConfig.service : null,
          providerReference: provisioned.serverId,
          osImage: osImageConfig.osImage ?? null,
        });

        if (refreshedItem) {
          await this.addonLifecycleService.activateAfterProvisioning({
            subscription,
            plan,
            item: refreshedItem,
            provider,
          });
        }
      }

      this.logger.log(`Provisioned subscription item ${itemId}`);
    } catch (error) {
      // Revoked or changed credentials of the customer's own account surface as an invalid account (never throws).
      void this.cloudAccounts?.reverifyAfterFailure(item.customerCloudAccountId);

      if (hostname) {
        try {
          await this.hostnameReservationService.releaseHostname(itemId);
        } catch (releaseError) {
          this.logger.warn(`Failed to release hostname after provisioning failure: ${(releaseError as Error).message}`);
        }
      }

      const leftoverServerId = (error as { leftoverServerId?: string }).leftoverServerId;

      if (!provisionedServerId && leftoverServerId) {
        provisionedServerId = leftoverServerId;
        await this.subscriptionItemsRepository.updateProviderReference(itemId, leftoverServerId);
      }

      // A real server was created before the failure (e.g. a post-provision call threw). Keep the
      // records so the server stays tracked for teardown, and do not backorder (it already exists).
      if (provisionedServerId) {
        await this.subscriptionItemsRepository.updateProvisioningStatus(itemId, 'failed');
        this.logger.error(`Provisioning item ${itemId} failed after server creation: ${(error as Error).message}`);
        this.billingNotificationPublisher.publishSubscriptionProvisionFailed({
          subscription,
          itemId,
          errorMessage: (error as Error).message,
          providerReference: provisionedServerId,
        });

        return;
      }

      // No server was provisioned: roll back the half-created order so no dangling active
      // subscription remains, matching the out-of-stock path (only a backorder is left behind).
      await this.scriptDeliveryService?.wipeForItem(itemId);

      try {
        await this.subscriptionItemsRepository.delete(itemId);
        await this.subscriptionsRepository.delete(subscription.id);
      } catch (rollbackError) {
        this.logger.warn(
          `Failed to roll back subscription ${subscription.id} after provisioning failure: ${(rollbackError as Error).message}`,
        );
      }

      if (subscription.autoBackorder) {
        await this.backorderService.create({
          userId: subscription.userId,
          serviceTypeId: item.serviceTypeId,
          planId: subscription.planId,
          requestedConfigSnapshot: effectiveConfig,
          providerErrors: { reason: (error as Error).message },
        });
      }

      this.billingNotificationPublisher.publishSubscriptionProvisionFailed({
        subscription,
        itemId,
        errorMessage: (error as Error).message,
      });

      this.logger.error(`Provisioning item ${itemId} failed: ${(error as Error).message}`);
    }
  }

  /**
   * Confirms the generated key can authenticate as root. Port-open alone is not enough:
   * sshd may accept TCP before cloud-init writes authorized_keys.
   * Retries every 30s for up to 5 minutes.
   */
  private async waitForProvisionedSshAccess(publicIp: string, privateKey: string, itemId: string): Promise<void> {
    const deadline = Date.now() + PROVISIONING_SSH_RETRY_WINDOW_MS;
    let attempt = 0;
    let lastError: Error | undefined;

    this.logger.log(
      `Waiting for SSH login on ${publicIp}:${PROVISIONING_SSH_PORT} after provisioning ` +
        `(retry every ${PROVISIONING_SSH_RETRY_INTERVAL_MS / 1000}s for ${PROVISIONING_SSH_RETRY_WINDOW_MS / 1000}s)`,
    );

    while (Date.now() <= deadline) {
      attempt += 1;

      try {
        const remainingMs = Math.max(1_000, deadline - Date.now());

        await this.sshExecutor.waitUntilReachable(publicIp, PROVISIONING_SSH_PORT, {
          timeoutMs: Math.min(PROVISIONING_SSH_RETRY_INTERVAL_MS - 1_000, remainingMs),
        });

        const result = await this.sshExecutor.exec(
          publicIp,
          PROVISIONING_SSH_PORT,
          PROVISIONING_SSH_USER,
          privateKey,
          PROVISIONING_SSH_PROBE_COMMAND,
          // First connection to the new server: pins its host key (trust on first use).
          { commandTimeoutMs: PROVISIONING_SSH_PROBE_TIMEOUT_MS, subscriptionItemId: itemId },
        );

        if (result.code !== 0) {
          throw new Error(
            `SSH login probe on ${publicIp} exited with code ${result.code}` +
              (result.stderr?.trim() ? `: ${result.stderr.trim()}` : ''),
          );
        }

        this.logger.log(`SSH login succeeded on ${publicIp}:${PROVISIONING_SSH_PORT} (attempt ${attempt})`);

        return;
      } catch (error) {
        lastError = error instanceof Error ? error : new Error(String(error));
        this.logger.warn(
          `SSH login attempt ${attempt} on ${publicIp}:${PROVISIONING_SSH_PORT} failed: ${lastError.message}`,
        );
      }

      const remainingMs = deadline - Date.now();

      if (remainingMs <= 0) {
        break;
      }

      await this.delay(Math.min(PROVISIONING_SSH_RETRY_INTERVAL_MS, remainingMs));
    }

    throw (
      lastError ??
      new Error(
        `SSH login did not succeed on ${publicIp}:${PROVISIONING_SSH_PORT} within ${PROVISIONING_SSH_RETRY_WINDOW_MS}ms`,
      )
    );
  }

  private delay(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  async listSubscriptions(userId: string, limit: number, offset: number, search?: string) {
    return await this.subscriptionsRepository.findAllByUser(userId, limit, offset, search);
  }

  async getSubscriptionsSummary(userId: string): Promise<{
    total: number;
    active: number;
    pendingBackorders: number;
  }> {
    const [total, active, pendingBackorders] = await Promise.all([
      this.subscriptionsRepository.countByUserId(userId),
      this.subscriptionsRepository.countByUserIdAndStatus(userId, SubscriptionStatus.ACTIVE),
      this.backordersRepository.countOpenByUserId(userId),
    ]);

    return { total, active, pendingBackorders };
  }

  async getSubscription(subscriptionId: string, userId: string) {
    const subscription = await this.subscriptionsRepository.findByIdOrThrow(subscriptionId);

    if (subscription.userId !== userId) {
      throw new BadRequestException('Subscription does not belong to user');
    }

    return subscription;
  }

  async cancelSubscription(subscriptionId: string, userId: string): Promise<SubscriptionEntity> {
    const subscription = await this.getSubscription(subscriptionId, userId);
    const plan = await this.servicePlansRepository.findByIdOrThrow(subscription.planId);

    if (subscription.status === SubscriptionStatus.PENDING_CONFIRMATION) {
      return await this.cancelUnconfirmed(subscription, plan, 'Cancelled by the customer before confirmation');
    }

    const decision = this.cancellationPolicyService.evaluate(
      subscription.createdAt,
      subscription.currentPeriodEnd,
      plan.cancelAtPeriodEnd,
      plan.minCommitmentDays,
      plan.noticeDays,
      new Date(),
      {
        billInAdvance: plan.billInAdvance === true,
        oneTime: plan.billingIntervalType === BillingIntervalType.ONCE,
      },
    );

    if (!decision.canCancel) {
      throw new BadRequestException(decision.reason || 'Cancellation not permitted');
    }

    // The next period was paid at the provider already: it is still charged, and the subscription ends with it.
    const committed =
      !!subscription.currentPeriodEnd && ((await this.ordering?.isNextPeriodCommitted(subscriptionId)) ?? false);
    const canceled = await this.subscriptionsRepository.update(subscriptionId, {
      status: committed ? SubscriptionStatus.ACTIVE : SubscriptionStatus.PENDING_CANCEL,
      cancelRequestedAt: new Date(),
      cancelEffectiveAt: committed
        ? this.billingScheduleService.calculateSchedule(
            plan.billingIntervalType,
            plan.billingIntervalValue,
            plan.billingDayOfMonth,
            subscription.currentPeriodEnd,
          ).currentPeriodEnd
        : decision.effectiveAt,
    });

    this.billingNotificationPublisher.publishSubscription('subscription.cancel_scheduled', canceled, plan);
    this.indexSubscription(canceled, plan.name);
    this.customerTrustScoreService.triggerRecomputeForUser(canceled.userId);
    await this.billingEmailPublisher.publishSubscriptionCancelScheduled(canceled, plan.name);

    return canceled;
  }

  /**
   * Ends a subscription that was never confirmed: nothing was provisioned, billed or withdrawn, so it is cancelled
   * right away and its reservation released. Used by customer cancellation and administrator decline.
   */
  async cancelUnconfirmed(
    subscription: SubscriptionEntity,
    plan: ServicePlanEntity,
    reason: string,
    event: 'subscription.canceled' | 'subscription.declined' = 'subscription.canceled',
  ): Promise<SubscriptionEntity> {
    const now = new Date();
    const moved = await this.subscriptionsRepository.transitionStatus(
      subscription.id,
      [SubscriptionStatus.PENDING_CONFIRMATION],
      {
        status: SubscriptionStatus.CANCELED,
        cancelRequestedAt: now,
        cancelEffectiveAt: now,
        confirmationDecidedAt: now,
        nextBillingAt: null as unknown as undefined,
      },
    );

    if (!moved) {
      throw new ConflictException('The order was already decided');
    }

    const canceled = await this.subscriptionsRepository.findByIdOrThrow(subscription.id);

    this.logger.log(`Subscription ${subscription.id} ended before confirmation: ${reason}`);
    this.billingNotificationPublisher.publishSubscription(event, canceled, plan);
    this.indexSubscription(canceled, plan.name);
    // Never confirmed: nothing was charged, every reservation is released.
    await this.subscriptionShop?.onEnded(canceled, { releaseAll: true });

    return canceled;
  }

  async resumeSubscription(subscriptionId: string, userId: string): Promise<SubscriptionEntity> {
    const subscription = await this.getSubscription(subscriptionId, userId);
    const scheduled = subscription.status === SubscriptionStatus.ACTIVE && !!subscription.cancelEffectiveAt;

    if (subscription.status !== SubscriptionStatus.PENDING_CANCEL && !scheduled) {
      throw new BadRequestException('Subscription is not pending cancel');
    }

    const plan = await this.servicePlansRepository.findByIdOrThrow(subscription.planId);
    const resumed = await this.subscriptionsRepository.update(subscriptionId, {
      status: SubscriptionStatus.ACTIVE,
      resumedAt: new Date(),
      cancelRequestedAt: null,
      cancelEffectiveAt: null,
    });

    this.billingNotificationPublisher.publishSubscription('subscription.resumed', resumed, plan);
    this.indexSubscription(resumed, plan.name);
    this.customerTrustScoreService.triggerRecomputeForUser(resumed.userId);
    await this.billingEmailPublisher.publishSubscriptionResumed(resumed, plan.name);

    return resumed;
  }

  async withdrawSubscription(
    subscriptionId: string,
    userId: string,
  ): Promise<{ subscription: SubscriptionEntity; withdrawalResult?: WithdrawalResultDto }> {
    await this.getSubscription(subscriptionId, userId);

    return this.executeWithdrawal(subscriptionId);
  }

  async executeWithdrawal(
    subscriptionId: string,
  ): Promise<{ subscription: SubscriptionEntity; withdrawalResult?: WithdrawalResultDto }> {
    const subscription = await this.subscriptionsRepository.findByIdOrThrow(subscriptionId);
    const plan = await this.servicePlansRepository.findByIdOrThrow(subscription.planId);
    const serviceType = plan.serviceTypeId
      ? await this.serviceTypesRepository.findByIdOrThrow(plan.serviceTypeId)
      : { disallowStatutoryWithdrawal: false };
    const items = await this.subscriptionItemsRepository.findBySubscription(subscriptionId);
    const decision = this.withdrawalPolicyService.evaluate({
      subscriptionStatus: subscription.status,
      items,
      serviceType,
    });

    if (!decision.canWithdraw) {
      throw new BadRequestException(decision.reason || 'Withdrawal not permitted');
    }

    await this.backordersRepository.cancelPendingForUserPlan(subscription.userId, subscription.planId);

    const withdrawnAt = new Date();
    const phase = decision.phase === 'withdrawal_period' ? 'withdrawal_period' : 'unprovisioned';
    const estimatedRefundGross = await this.withdrawalRefundService.estimateRefundGross(
      subscription,
      phase === 'unprovisioned',
    );

    // Record the withdrawal and hand teardown (deprovision + refund) to the queue,
    // mirroring the pending_cancel expiration flow. The refund is applied when the
    // withdrawal unit job runs, so the response returns an estimate, not the final credit.
    await this.subscriptionsRepository.update(subscriptionId, {
      status: SubscriptionStatus.PENDING_WITHDRAWAL,
      withdrawnAt,
      withdrawPhase: phase,
    });

    const updated = await this.subscriptionsRepository.findByIdOrThrow(subscriptionId);

    this.billingNotificationPublisher.publishSubscription('subscription.updated', updated, plan);
    this.indexSubscription(updated, plan.name);
    this.customerTrustScoreService.triggerRecomputeForUser(updated.userId);

    const withdrawalResult: WithdrawalResultDto = {
      refundGross: estimatedRefundGross,
      paymentRefundStatus: estimatedRefundGross ? 'pending' : 'not_applicable',
    };

    return { subscription: updated, withdrawalResult };
  }

  async instantCancelSubscription(
    subscriptionId: string,
    userId: string,
  ): Promise<{ subscription: SubscriptionEntity }> {
    await this.getSubscription(subscriptionId, userId);

    return this.executeInstantCancel(subscriptionId);
  }

  async executeInstantCancel(subscriptionId: string): Promise<{ subscription: SubscriptionEntity }> {
    const subscription = await this.subscriptionsRepository.findByIdOrThrow(subscriptionId);
    const allowedStatuses: SubscriptionStatus[] = [
      SubscriptionStatus.ACTIVE,
      SubscriptionStatus.PENDING_CANCEL,
      SubscriptionStatus.PENDING_BACKORDER,
    ];

    if (!allowedStatuses.includes(subscription.status)) {
      throw new BadRequestException('Instant cancel is not permitted for this subscription');
    }

    const plan = await this.servicePlansRepository.findByIdOrThrow(subscription.planId);

    await this.backordersRepository.cancelPendingForUserPlan(subscription.userId, subscription.planId);

    const instantCanceledAt = new Date();

    await this.subscriptionsRepository.update(subscriptionId, {
      status: SubscriptionStatus.PENDING_INSTANT_CANCEL,
      instantRemoval: true,
      instantCanceledAt,
      cancelEffectiveAt: null,
    });

    const updated = await this.subscriptionsRepository.findByIdOrThrow(subscriptionId);

    this.billingNotificationPublisher.publishSubscription('subscription.updated', updated, plan);
    this.indexSubscription(updated, plan.name);
    this.customerTrustScoreService.triggerRecomputeForUser(updated.userId);

    return { subscription: updated };
  }

  async mapToResponse(
    subscription: SubscriptionEntity,
    items = [] as Awaited<ReturnType<SubscriptionItemsRepository['findBySubscription']>>,
    serviceType?: { disallowStatutoryWithdrawal: boolean },
    withdrawalResult?: WithdrawalResultDto,
    standardPlan?: ServicePlanEntity,
  ): Promise<SubscriptionResponseDto> {
    // Prices of customer cloud subscriptions come from the plan's customer cloud price set.
    const plan = standardPlan
      ? planPricingViewFor(subscriptionPlan(standardPlan, subscription), subscription.priceVariant)
      : undefined;
    let eligibility: WithdrawalEligibilityDto | undefined;
    let periodTotalPrice: number | undefined;
    const currency = normalizeCurrency(subscription.currency);

    if (plan && currency !== DEFAULT_CURRENCY) {
      const taxContext = await this.invoiceTaxContextService.resolveForUser(subscription.userId);

      // Display only: in the subscription currency from its frozen pricing snapshot (no price without a rate).
      periodTotalPrice = await resolvePeriodTotalPriceInCurrency({
        currency,
        plan,
        priceVariant: subscription.priceVariant,
        items,
        subscriptionCurrencyPricing: this.subscriptionCurrencyPricing,
        providerServerTypesService: this.providerServerTypesService,
        taxCalculationService: this.taxCalculationService,
        computeOptions: {
          taxTreatment: taxContext.treatment,
          forceChargeNonEuIssuerEuB2b: taxContext.forceChargeNonEuIssuerEuB2b,
        },
      });
    } else if (plan) {
      const taxContext = await this.invoiceTaxContextService.resolveForUser(subscription.userId);

      // Display only: a legacy item without a stored base price whose provider price has no exchange rate shows no
      // period price instead of failing the whole response.
      periodTotalPrice = await resolvePeriodTotalPrice(
        plan,
        this.pricingService,
        this.taxCalculationService,
        this.providerServerTypesService,
        {
          items,
          computeOptions: {
            taxTreatment: taxContext.treatment,
            forceChargeNonEuIssuerEuB2b: taxContext.forceChargeNonEuIssuerEuB2b,
          },
        },
      ).catch(ignoreProviderPriceUnavailable);
    }

    if (serviceType) {
      const decision = this.withdrawalPolicyService.evaluate({
        subscriptionStatus: subscription.status,
        items,
        serviceType,
        statutoryWithdrawalRestartedAt: subscription.statutoryWithdrawalRestartedAt,
      });
      let estimatedRefundGross: number | undefined;

      if (decision.canWithdraw) {
        estimatedRefundGross = await this.withdrawalRefundService.estimateRefundGross(
          subscription,
          decision.phase === 'unprovisioned',
        );
      }

      eligibility = {
        canWithdraw: decision.canWithdraw,
        phase: decision.phase,
        deadline: decision.deadline,
        reason: decision.reason,
        estimatedRefundGross,
      };
    }

    // Stack labels follow the tenant's integrated script names.
    const stackLabels = (await this.integratedScriptCatalog?.labelResolver()) ?? this.integratedStackRegistry;

    return {
      id: subscription.id,
      number: subscription.number,
      planId: subscription.planId,
      planName: plan?.name,
      userId: subscription.userId,
      status: subscription.status,
      currentPeriodStart: subscription.currentPeriodStart,
      currentPeriodEnd: subscription.currentPeriodEnd,
      nextBillingAt: subscription.nextBillingAt,
      cancelRequestedAt: subscription.cancelRequestedAt,
      cancelEffectiveAt: subscription.cancelEffectiveAt,
      resumedAt: subscription.resumedAt,
      withdrawnAt: subscription.withdrawnAt,
      instantRemoval: subscription.instantRemoval,
      instantCanceledAt: subscription.instantCanceledAt,
      deliveryAddress: subscription.deliveryAddress ?? null,
      confirmationDecidedAt: subscription.confirmationDecidedAt ?? null,
      customerReferences: toCustomerReferencesPayload(subscription),
      withdrawalEligibility: eligibility,
      withdrawalResult,
      periodTotalPrice,
      ...(plan ? await this.startTotalPrices(subscription, plan) : {}),
      currency,
      priceVariant: subscription.priceVariant ?? 'standard',
      meters: await this.meterBillingService.buildSubscriptionMeterSummaries({
        subscription,
        periodStart: subscription.currentPeriodStart,
        periodEnd: subscription.currentPeriodEnd,
      }),
      items: items.map((item) => mapSubscriptionItemToResponse(item, stackLabels, plan?.name)),
      createdAt: subscription.createdAt,
      updatedAt: subscription.updatedAt,
    };
  }

  /** Setup fee and first price of the plan as the customer pays them (gross); empty for plans without either. */
  private async startTotalPrices(
    subscription: SubscriptionEntity,
    plan: ServicePlanEntity,
  ): Promise<Pick<SubscriptionResponseDto, 'setupFeeTotalPrice' | 'firstPeriodTotalPrice' | 'firstPeriodEndsAt'>> {
    const setupNet = Number(subscription.setupFeeNet ?? 0);
    const rate = subscriptionFirstRate(plan, subscription);

    if (!rate && !(setupNet > 0)) {
      return {};
    }

    const { treatment, forceChargeNonEuIssuerEuB2b } = await this.invoiceTaxContextService.resolveForUser(
      subscription.userId,
    );
    const gross = (unitPriceNet: number): number =>
      this.taxCalculationService.computeLines(
        [{ description: 'Start price', quantity: 1, unitPriceNet, taxCategory: resolvePlanTaxCategory(plan) }],
        { taxTreatment: treatment, forceChargeNonEuIssuerEuB2b },
      ).totalGross;

    return {
      ...(setupNet > 0 ? { setupFeeTotalPrice: gross(setupNet) } : {}),
      ...(rate ? { firstPeriodTotalPrice: gross(rate.periodNet), firstPeriodEndsAt: rate.until } : {}),
    };
  }

  /** Prices for the order confirmation, when the start of the subscription costs something else than its renewal. */
  private async confirmationStartPrices(created: SubscriptionEntity, plan: ServicePlanEntity) {
    if (created.setupFeeNet == null && created.firstPeriodNet == null) {
      return undefined;
    }

    try {
      const items = await this.subscriptionItemsRepository.findBySubscription(created.id);
      const response = await this.mapToResponse(created, items, undefined, undefined, plan);

      return {
        setupFee: response.setupFeeTotalPrice,
        firstPrice: response.firstPeriodTotalPrice,
        firstPeriodEndsAt: response.firstPeriodEndsAt,
        renewalPrice: response.periodTotalPrice,
      };
    } catch (error) {
      this.logger.warn(`Start prices of ${created.number} are missing in its email: ${(error as Error).message}`);

      return undefined;
    }
  }

  async mapManyToResponses(subscriptions: SubscriptionEntity[]): Promise<SubscriptionResponseDto[]> {
    if (subscriptions.length === 0) {
      return [];
    }

    const subscriptionIds = subscriptions.map((s) => s.id);
    const items = await this.subscriptionItemsRepository.findBySubscriptionIds(subscriptionIds);
    const itemsBySubscription = new Map<string, typeof items>();

    for (const item of items) {
      const list = itemsBySubscription.get(item.subscriptionId) ?? [];

      list.push(item);
      itemsBySubscription.set(item.subscriptionId, list);
    }

    const planIds = [...new Set(subscriptions.map((s) => s.planId))];
    const plansByPlanId = new Map<string, ServicePlanEntity>();
    const serviceTypesByPlan = new Map<
      string,
      { disallowStatutoryWithdrawal: boolean } | Awaited<ReturnType<ServiceTypesRepository['findByIdOrThrow']>>
    >();

    for (const planId of planIds) {
      const plan = await this.servicePlansRepository.findByIdOrThrow(planId);
      const serviceType = plan.serviceTypeId
        ? await this.serviceTypesRepository.findByIdOrThrow(plan.serviceTypeId)
        : { disallowStatutoryWithdrawal: false };

      plansByPlanId.set(planId, plan);
      serviceTypesByPlan.set(planId, serviceType);
    }

    return await Promise.all(
      subscriptions.map((subscription) =>
        this.mapToResponse(
          subscription,
          itemsBySubscription.get(subscription.id) ?? [],
          serviceTypesByPlan.get(subscription.planId),
          undefined,
          plansByPlanId.get(subscription.planId),
        ),
      ),
    );
  }

  private indexSubscription(subscription: SubscriptionEntity, planName?: string): void {
    this.billingSearchIndexService.scheduleUpsert(
      'subscriptions',
      mapSubscriptionToSearchDocument(subscription, getRequiredTenantId(), { planName }),
    );
  }
}

function omitKeys(config: Record<string, unknown>, keys: readonly string[]): Record<string, unknown> {
  return Object.fromEntries(Object.entries(config).filter(([key]) => !keys.includes(key)));
}
