import { DEFAULT_CURRENCY, normalizeCurrency } from '@forepath/shared/shared/util-currency';
import { BadRequestException, Injectable, Logger, Optional } from '@nestjs/common';

import {
  CustomerCloudAccountMode,
  normalizeCustomerCloudAccountMode,
} from '../cloud-accounts/constants/customer-cloud.constants';
import { ServiceHostnameDnsService } from '../dns/services/service-hostname-dns.service';
import type { BackorderResponseDto } from '../dto/backorder-response.dto';
import { BackorderEntity, BackorderStatus } from '../entities/backorder.entity';
import { SubscriptionStatus } from '../entities/subscription.entity';
import { BillingNotificationPublisher } from '../notifications/billing-notification.publisher';
import { BackordersRepository } from '../repositories/backorders.repository';
import { ServicePlansRepository } from '../repositories/service-plans.repository';
import { ServiceTypesRepository } from '../repositories/service-types.repository';
import { SubscriptionItemsRepository } from '../repositories/subscription-items.repository';
import { SubscriptionsRepository } from '../repositories/subscriptions.repository';
import type { DeliveryAddressSnapshot } from '../shop/constants/shop.constants';
import { describeShortages } from '../shop/services/inventory-reservation.service';
import { SubscriptionShopService } from '../shop/services/subscription-shop.service';
import { validateConfigSchema } from '../utils/config-validation.utils';
import { type CustomerReferenceSnapshot, pickCustomerReferences } from '../utils/customer-reference.utils';
import {
  applyIntegratedStackOrderHooks,
  canonicalizeOrderServiceInConfig,
  provisioningServiceAllowlist,
} from '../utils/integrated-stack-order.utils';
import {
  OS_IMAGE_CONFIG_KEY,
  OS_IMAGE_PROVIDER_REF_CONFIG_KEY,
  readRequestedOsImage,
  resolveProvisioningOsImageConfig,
  stripOsImageFromRequestedConfig,
  stripOsImageInternalKeysFromConfig,
} from '../utils/os-image.utils';
import { isProviderUsable, resolveOrderProvider } from '../utils/provider-availability.utils';
import { fallbackServerTypeOf } from '../utils/provider-defaults.utils';
import { getProvisioningCredentials, normalizeStoredProviderDefaults } from '../utils/provider-env-defaults.utils';
import { resolveProviderInfrastructureConfig } from '../utils/provider-infrastructure-config.utils';
import {
  mirrorGeographyInConfig,
  readRequestedGeography,
  resolveDefaultGeographyForProvider,
  resolveProvisioningRegion,
  stripGeographyByProviderFromConfig,
  stripGeographyFromRequestedConfig,
} from '../utils/provider-location.utils';
import {
  assertProviderAllowed,
  resolvePlanAllowedProviders,
  resolveServiceTypeAllowedProviders,
  stripProviderFromRequestedConfig,
} from '../utils/provider-selection.utils';
import {
  assertServerTypeAllowed,
  normalizeAllowedServerTypes,
  resolveDefaultServerTypeForProvider,
  stripServerTypeByProviderFromConfig,
  stripServerTypeFromRequestedConfig,
} from '../utils/provider-server-type.utils';
import { stripPlatformControlledConfig } from '../utils/requested-config.utils';
import {
  applyResolvedProvisioningSelectionToConfig,
  resolveOrderProvisioningSelection,
} from '../utils/scripts/plan-provisioning-options.utils';
import { normalizeProvisioningService } from '../utils/scripts/script-dispatch.utils';
import {
  BILLING_BASE_PRICE_CONFIG_KEY,
  ignoreProviderPriceUnavailable,
  resolvePeriodTotalPrice,
} from '../utils/server-type-billing.utils';
import { generateSshKeyPair } from '../utils/ssh-key.utils';
import { resolvePeriodTotalPriceInCurrency } from '../utils/subscription-period-price-display.util';

import { AvailabilityService } from './availability.service';
import { BillingScheduleService, scheduleColumns } from './billing-schedule.service';
import { CustomerCurrencyService } from './customer-currency.service';
import { HostnameReservationService } from './hostname-reservation.service';
import { IntegratedStackRegistryService } from './integrated-stack-registry.service';
import { InvoiceTaxContextService } from './invoice-tax-context.service';
import { OsImageSelectionService } from './os-image-selection.service';
import { PlanInfrastructurePriceService } from './plan-infrastructure-price.service';
import { PricingService } from './pricing.service';
import { ProviderCatalogDispatchService } from './provider-catalog-dispatch.service';
import { ProviderRegistryService } from './provider-registry.service';
import { ProviderServerTypesService } from './provider-server-types.service';
import { ProvisioningDispatchService } from './provisioning-dispatch.service';
import { ScriptDeliveryService } from './script-delivery.service';
import { ScriptDispatchService } from './script-dispatch.service';
import { ScriptService } from './script.service';
import { StartRatesService, subscriptionStartRateColumns } from './start-rates.service';
import { SubscriptionCurrencyPricingService } from './subscription-currency-pricing.service';
import { SubscriptionPeriodChargeService } from './subscription-period-charge.service';
import { SubscriptionSetupFeeService } from './subscription-setup-fee.service';
import { TaxCalculationService } from './tax-calculation.service';

@Injectable()
export class BackorderService {
  private readonly logger = new Logger(BackorderService.name);

  constructor(
    private readonly backordersRepository: BackordersRepository,
    private readonly availabilityService: AvailabilityService,
    private readonly servicePlansRepository: ServicePlansRepository,
    private readonly serviceTypesRepository: ServiceTypesRepository,
    private readonly subscriptionsRepository: SubscriptionsRepository,
    private readonly subscriptionItemsRepository: SubscriptionItemsRepository,
    private readonly billingScheduleService: BillingScheduleService,
    private readonly provisioningDispatchService: ProvisioningDispatchService,
    private readonly hostnameReservationService: HostnameReservationService,
    private readonly serviceHostnameDnsService: ServiceHostnameDnsService,
    private readonly scriptService: ScriptService,
    private readonly providerServerTypesService: ProviderServerTypesService,
    private readonly pricingService: PricingService,
    private readonly taxCalculationService: TaxCalculationService,
    private readonly invoiceTaxContextService: InvoiceTaxContextService,
    private readonly subscriptionPeriodChargeService: SubscriptionPeriodChargeService,
    private readonly scriptDispatchService: ScriptDispatchService,
    private readonly providerCatalogDispatchService: ProviderCatalogDispatchService,
    private readonly providerRegistry: ProviderRegistryService,
    private readonly planPrices: PlanInfrastructurePriceService,
    @Optional() private readonly customerCurrencyService?: CustomerCurrencyService,
    @Optional() private readonly subscriptionCurrencyPricing?: SubscriptionCurrencyPricingService,
    @Optional() private readonly notifications?: BillingNotificationPublisher,
    @Optional() private readonly subscriptionShop?: SubscriptionShopService,
    @Optional() private readonly scriptDeliveryService?: ScriptDeliveryService,
    @Optional() private readonly osImageSelection?: OsImageSelectionService,
    @Optional() private readonly integratedStackRegistry?: IntegratedStackRegistryService,
    @Optional() private readonly startRates?: StartRatesService,
    @Optional() private readonly setupFees?: SubscriptionSetupFeeService,
  ) {}

  async create(data: {
    userId: string;
    serviceTypeId: string;
    planId: string;
    requestedConfigSnapshot: Record<string, unknown>;
    providerErrors?: Record<string, unknown>;
    preferredAlternatives?: Record<string, unknown>;
    /** Plans that ship goods: the address chosen at order time. */
    deliveryAddress?: DeliveryAddressSnapshot | null;
    /** The customer's references of the order, carried to the subscription created once available. */
    customerReferences?: CustomerReferenceSnapshot | null;
  }): Promise<BackorderEntity> {
    const backorder = await this.backordersRepository.create({
      userId: data.userId,
      serviceTypeId: data.serviceTypeId,
      planId: data.planId,
      requestedConfigSnapshot: data.requestedConfigSnapshot,
      providerErrors: data.providerErrors ?? {},
      preferredAlternatives: data.preferredAlternatives ?? {},
      deliveryAddress: data.deliveryAddress ?? null,
      ...pickCustomerReferences(data.customerReferences),
      status: BackorderStatus.PENDING,
    });

    this.notifications?.publishBackorder('backorder.created', backorder);

    return backorder;
  }

  async listForUser(
    userId: string,
    limit: number,
    offset: number,
    search?: string,
    statuses?: BackorderStatus[],
  ): Promise<BackorderEntity[]> {
    return await this.backordersRepository.findAllByUser(userId, limit, offset, search, statuses);
  }

  async cancel(backorderId: string): Promise<BackorderEntity> {
    const backorder = await this.backordersRepository.findByIdOrThrow(backorderId);

    // Failed backorders are never retried again: cancelling closes them (admin backorders page).
    if (
      backorder.status !== BackorderStatus.PENDING &&
      backorder.status !== BackorderStatus.RETRYING &&
      backorder.status !== BackorderStatus.FAILED
    ) {
      throw new BadRequestException('Only pending, retrying or failed backorders can be cancelled');
    }

    const cancelled = await this.backordersRepository.update(backorderId, { status: BackorderStatus.CANCELLED });

    this.notifications?.publishBackorder('backorder.canceled', cancelled);

    return cancelled;
  }

  async markRetrying(backorderId: string): Promise<BackorderEntity> {
    return await this.backordersRepository.update(backorderId, { status: BackorderStatus.RETRYING });
  }

  /**
   * Fulfils a pending / retrying backorder (creates the subscription and provisions the server when available).
   * Runs in the backorder retry job (coordinator units and customer retries) and inline for admin retries.
   *
   * The backorder is claimed atomically first (`fulfilling`): a concurrent retry finds it claimed and skips, so one
   * backorder never creates two subscriptions or servers. A failed attempt releases the claim back to its previous
   * status so the next retry picks it up again. `allowInactivePlan` (admin retries) fulfils backorders of plans that
   * were deactivated meanwhile; otherwise such a backorder stays open (`retrying`) with a failure reason.
   */
  async retry(backorderId: string, options: { allowInactivePlan?: boolean } = {}): Promise<BackorderEntity> {
    const backorder = await this.backordersRepository.findByIdOrThrow(backorderId);

    // A backorder may have been cancelled (e.g. via subscription withdrawal/cancellation) or already
    // resolved between coordinator enqueue and this unit job. Never provision a non-actionable backorder,
    // otherwise a customer who withdrew or cancelled could still get a server created.
    if (backorder.status !== BackorderStatus.PENDING && backorder.status !== BackorderStatus.RETRYING) {
      this.logger.log(`Skipping backorder ${backorderId}; status is ${backorder.status}`);

      return backorder;
    }

    if (!(await this.backordersRepository.claimForFulfilment(backorderId))) {
      this.logger.log(`Skipping backorder ${backorderId}; another retry claimed it`);

      return await this.backordersRepository.findByIdOrThrow(backorderId);
    }

    const previousStatus = backorder.status;

    try {
      return await this.fulfilClaimed(backorderId, backorder, options);
    } catch (error) {
      try {
        await this.backordersRepository.releaseFulfilmentClaim(backorderId, previousStatus);
      } catch (releaseError) {
        this.logger.error(
          `Failed to release the fulfilment claim of backorder ${backorderId}: ${(releaseError as Error).message}`,
        );
      }

      throw error;
    }
  }

  /** Fulfilment of a claimed (`fulfilling`) backorder; every return path resolves the claim. */
  private async fulfilClaimed(
    backorderId: string,
    backorder: BackorderEntity,
    options: { allowInactivePlan?: boolean },
  ): Promise<BackorderEntity> {
    const plan = await this.servicePlansRepository.findByIdOrThrow(backorder.planId);

    if (!plan.isActive && options.allowInactivePlan !== true) {
      return await this.backordersRepository.update(backorderId, {
        status: BackorderStatus.RETRYING,
        failureReason: 'This plan is no longer available for ordering',
      });
    }

    // Required customer cloud plans never run on the platform: a backorder carries no cloud account.
    if (normalizeCustomerCloudAccountMode(plan.customerCloudAccountMode) === CustomerCloudAccountMode.REQUIRED) {
      return await this.backordersRepository.update(backorderId, {
        status: BackorderStatus.RETRYING,
        failureReason: "This plan runs in the customer's own cloud account and cannot be backordered",
      });
    }

    // Plans that ship goods wait until their articles are in stock again (above minimum stock).
    if (this.subscriptionShop?.shipsGoods(plan)) {
      const shortages = await this.subscriptionShop.shortages(plan);

      if (shortages.length > 0) {
        return await this.backordersRepository.update(backorderId, {
          status: BackorderStatus.RETRYING,
          failureReason: describeShortages(shortages),
        });
      }
    }

    const serviceType = await this.serviceTypesRepository.findByIdOrThrow(plan.serviceTypeId);
    const allowCustomerLocationSelection = plan.allowCustomerLocationSelection === true;
    const allowCustomerServerTypeSelection = plan.allowCustomerServerTypeSelection === true;
    const allowCustomerProviderSelection = plan.allowCustomerProviderSelection === true;
    const allowCustomerOsImageSelection = plan.allowCustomerOsImageSelection === true;
    // Price and platform settings of the request are resolved again below.
    const customerConfig = stripPlatformControlledConfig(
      backorder.requestedConfigSnapshot,
      this.providerRegistry.getProviders?.() ?? [],
    );
    let sanitizedSnapshot = allowCustomerLocationSelection
      ? customerConfig
      : stripGeographyFromRequestedConfig(customerConfig);

    sanitizedSnapshot = allowCustomerServerTypeSelection
      ? sanitizedSnapshot
      : stripServerTypeFromRequestedConfig(sanitizedSnapshot);
    sanitizedSnapshot = allowCustomerProviderSelection
      ? sanitizedSnapshot
      : stripProviderFromRequestedConfig(sanitizedSnapshot);
    sanitizedSnapshot = allowCustomerOsImageSelection
      ? sanitizedSnapshot
      : stripOsImageFromRequestedConfig(sanitizedSnapshot);
    const baseConfig = plan.providerConfigDefaults ?? {};
    const effectiveConfig: Record<string, unknown> = {
      ...(baseConfig || {}),
      ...sanitizedSnapshot,
    };

    stripServerTypeByProviderFromConfig(effectiveConfig);
    stripGeographyByProviderFromConfig(effectiveConfig);
    // Re-resolved below against the plan's current OS image rules.
    stripOsImageInternalKeysFromConfig(effectiveConfig);
    delete effectiveConfig[OS_IMAGE_CONFIG_KEY];

    try {
      const selection = resolveOrderProvisioningSelection(plan.providerConfigDefaults ?? {}, sanitizedSnapshot);

      applyResolvedProvisioningSelectionToConfig(effectiveConfig, selection);
    } catch (error) {
      throw new BadRequestException((error as Error).message);
    }

    if (allowCustomerProviderSelection) {
      const requestedProvider =
        typeof sanitizedSnapshot['provider'] === 'string' ? sanitizedSnapshot['provider'].trim() : '';

      if (requestedProvider) {
        const allowedError = assertProviderAllowed(requestedProvider, resolvePlanAllowedProviders(plan, serviceType));

        if (allowedError) {
          throw new BadRequestException(allowedError);
        }
      }
    }

    const provider = resolveOrderProvider(serviceType, plan, sanitizedSnapshot);
    const primaryForProvisioningCheck = resolveServiceTypeAllowedProviders(serviceType)[0] ?? undefined;

    if (!provider && this.providerCatalogDispatchService.requiresProvisioning(primaryForProvisioningCheck)) {
      throw new BadRequestException('provider could not be resolved for this service type');
    }

    if (
      provider &&
      this.providerCatalogDispatchService.requiresProvisioning(provider) &&
      !isProviderUsable(provider, serviceType)
    ) {
      return await this.backordersRepository.update(backorderId, {
        status: BackorderStatus.RETRYING,
        failureReason: 'The provider of this plan is currently not available',
      });
    }

    if (provider) {
      effectiveConfig.provider = provider;
    }

    if (provider && this.providerCatalogDispatchService.requiresProvisioning(provider)) {
      const planDefaultGeo = resolveDefaultGeographyForProvider(baseConfig, provider);
      const requestedGeo = readRequestedGeography(sanitizedSnapshot);
      const geography = allowCustomerLocationSelection
        ? requestedGeo || planDefaultGeo || resolveProvisioningRegion({}, provider)
        : planDefaultGeo || resolveProvisioningRegion({}, provider);

      mirrorGeographyInConfig(effectiveConfig, geography);
    }

    const planDefaultServerType = resolveDefaultServerTypeForProvider(baseConfig, provider);
    const requestedServerType =
      typeof sanitizedSnapshot['serverType'] === 'string' ? sanitizedSnapshot['serverType'].trim() : '';

    if (allowCustomerServerTypeSelection) {
      const allowed = normalizeAllowedServerTypes(plan.allowedServerTypes);
      const resolvedServerType = String(requestedServerType || planDefaultServerType || fallbackServerTypeOf(provider));
      const serverTypeError = assertServerTypeAllowed(resolvedServerType, allowed);

      if (serverTypeError) {
        throw new BadRequestException(serverTypeError);
      }

      effectiveConfig.serverType = resolvedServerType.trim();
    } else if (provider) {
      effectiveConfig.serverType = planDefaultServerType ?? fallbackServerTypeOf(provider);
    }

    const schemaForValidation =
      (provider ? this.providerRegistry.getProvider(provider)?.configSchema : undefined) ?? serviceType.configSchema;

    canonicalizeOrderServiceInConfig(effectiveConfig);

    const validationErrors = validateConfigSchema(schemaForValidation, effectiveConfig, {
      enumOverrides: this.integratedStackRegistry
        ? { service: provisioningServiceAllowlist(this.integratedStackRegistry) }
        : undefined,
    });

    if (validationErrors.length > 0) {
      throw new BadRequestException(validationErrors.join('; '));
    }

    // Stack order hooks (config normalization; the checks already ran when the order was placed).
    if (this.integratedStackRegistry) {
      applyIntegratedStackOrderHooks(this.integratedStackRegistry, effectiveConfig, { assert: false });
    }

    const service = normalizeProvisioningService(effectiveConfig.service as string | undefined);
    let customTemplate;
    let resolvedCustomEnv: Record<string, string> | undefined;

    if (service === 'custom') {
      const scriptId = effectiveConfig.scriptId as string | undefined;

      if (!scriptId?.trim()) {
        throw new BadRequestException('scriptId is required when service is custom');
      }

      customTemplate = await this.scriptService.findByIdForProvisioning(scriptId.trim());
      const requestedEnv = (sanitizedSnapshot?.['env'] ?? effectiveConfig['env']) as
        | Record<string, unknown>
        | undefined;

      resolvedCustomEnv = this.scriptService.resolveEnvironmentVariables(customTemplate, requestedEnv);
      effectiveConfig.env = resolvedCustomEnv;
    }

    const region = provider ? resolveProvisioningRegion(effectiveConfig, provider) : '';
    const serverType = effectiveConfig.serverType as string;
    const providerDefaults = normalizeStoredProviderDefaults(serviceType.providerDefaults);

    if (provider && this.providerCatalogDispatchService.requiresProvisioning(provider) && this.osImageSelection) {
      // Backorders carry no addons: only the provisioning option and the plan rules restrict the image.
      const resolvedOsImage = await this.osImageSelection.resolveOrderOsImage({
        plan,
        provider,
        providerDefaults,
        selection: {
          service: typeof effectiveConfig.service === 'string' ? effectiveConfig.service : service,
          scriptId: typeof effectiveConfig.scriptId === 'string' ? effectiveConfig.scriptId : null,
        },
        addons: [],
        requestedOsImage: allowCustomerOsImageSelection ? readRequestedOsImage(sanitizedSnapshot) : null,
        region,
        serverType,
      });

      if (resolvedOsImage) {
        effectiveConfig[OS_IMAGE_CONFIG_KEY] = resolvedOsImage.osImage;
        effectiveConfig[OS_IMAGE_PROVIDER_REF_CONFIG_KEY] = resolvedOsImage.osImageProviderRef;
      }
    }

    if (provider && this.providerCatalogDispatchService.requiresProvisioning(provider)) {
      await this.planPrices.assertServerTypeOffered({
        plan,
        provider,
        region,
        serverType,
        providerDefaults,
        priced: true,
      });

      const billingBasePrice = await this.planPrices.monthlyBase({
        plan,
        provider,
        region,
        serverType,
        providerDefaults,
      });

      if (billingBasePrice != null) {
        effectiveConfig[BILLING_BASE_PRICE_CONFIG_KEY] = billingBasePrice;
      }

      const availability = await this.availabilityService.checkAvailability(
        provider,
        region,
        serverType,
        providerDefaults,
      );

      if (!availability.isAvailable) {
        return await this.backordersRepository.update(backorderId, {
          status: BackorderStatus.RETRYING,
          failureReason: availability.reason,
          preferredAlternatives: availability.alternatives ?? {},
        });
      }
    }

    // The subscription bills in the customer's billing currency at fulfillment (priced before anything is written).
    const currency = normalizeCurrency(await this.customerCurrencyService?.resolve(backorder.userId));
    let itemConfigSnapshot: Record<string, unknown> = { ...effectiveConfig };

    if (currency !== DEFAULT_CURRENCY) {
      if (!this.subscriptionCurrencyPricing) {
        throw new BadRequestException(`Subscriptions in ${currency} are not available`);
      }

      itemConfigSnapshot = (
        await this.subscriptionCurrencyPricing.prepareOrderConfig({
          plan,
          currency,
          configSnapshot: itemConfigSnapshot,
          serviceType,
        })
      ).configSnapshot;
    }

    const startRates = await this.startRates?.order({
      plan,
      currency,
      configSnapshot: itemConfigSnapshot,
      serviceType,
    });
    const schedule = this.billingScheduleService.calculateSchedule(
      plan.billingIntervalType,
      plan.billingIntervalValue,
      plan.billingDayOfMonth,
    );
    const shop = this.subscriptionShop;
    const shipsGoods = shop?.shipsGoods(plan) === true;
    // The address chosen at order time; older backorders (and plans without goods) use the current default.
    const deliveryAddress =
      shipsGoods && shop ? (backorder.deliveryAddress ?? (await shop.defaultDeliveryAddress(backorder.userId))) : null;
    const createRecords = async () => {
      const created = await this.subscriptionsRepository.create({
        userId: backorder.userId,
        planId: backorder.planId,
        status: SubscriptionStatus.ACTIVE,
        ...scheduleColumns(schedule),
        ...(shipsGoods ? { deliveryAddress } : {}),
        ...pickCustomerReferences(backorder),
        ...(currency !== DEFAULT_CURRENCY ? { currency } : {}),
        ...subscriptionStartRateColumns(startRates),
      });
      const item = await this.subscriptionItemsRepository.create({
        subscriptionId: created.id,
        serviceTypeId: plan.serviceTypeId,
        configSnapshot: itemConfigSnapshot,
      });

      // Goods are reserved right away (like a regular order), before provisioning runs outside the lock.
      await shop?.onActivated(created, plan);

      return { created, item };
    };
    let records: Awaited<ReturnType<typeof createRecords>> | null;
    let shortageReason: string | null = null;

    if (shipsGoods && shop) {
      // Stock check and the reserving writes are atomic with every other reservation of the tenant.
      records = await shop.withReservationLock(async () => {
        const shortages = await shop.shortages(plan);

        if (shortages.length > 0) {
          shortageReason = describeShortages(shortages);

          return null;
        }

        return await createRecords();
      });
    } else {
      records = await createRecords();
    }

    if (!records) {
      return await this.backordersRepository.update(backorderId, {
        status: BackorderStatus.RETRYING,
        failureReason: shortageReason,
      });
    }

    const { created: subscription, item: baseItem } = records;

    if (provider && this.providerCatalogDispatchService.requiresProvisioning(provider)) {
      let hostname: string | null = null;
      let provisionedServerId: string | undefined;
      const credentials = getProvisioningCredentials(provider, serviceType.providerDefaults);

      try {
        hostname = await this.hostnameReservationService.reserveHostname(baseItem.id);
        const dnsTarget = await this.serviceHostnameDnsService.resolveTarget();

        await this.serviceHostnameDnsService.assignTarget(baseItem.id, dnsTarget);
        const { publicKey, privateKey } = generateSshKeyPair();

        await this.subscriptionItemsRepository.updateSshPrivateKey(baseItem.id, privateKey);
        effectiveConfig.sshPublicKey = publicKey;
        const baseDomain = dnsTarget.baseDomain;
        const builtUserData = this.scriptDispatchService.buildUserData({
          service: effectiveConfig.service as string | undefined,
          effectiveConfig,
          hostname,
          baseDomain,
          customTemplate,
          resolvedCustomEnv,
        });
        // Compatible providers get a small bootstrap stub fetching the full script; all others keep it inline.
        const userData =
          (await this.scriptDeliveryService?.prepareUserData({
            provider,
            subscriptionItemId: baseItem.id,
            userData: builtUserData,
          })) ?? builtUserData;
        const provisioningConfig = {
          name: hostname,
          serverType: effectiveConfig.serverType as string,
          location: region,
          ...resolveProviderInfrastructureConfig(effectiveConfig),
          userData,
          // Providers that support it also register the key at creation (no root password is issued).
          sshPublicKey: publicKey,
          ...resolveProvisioningOsImageConfig(
            effectiveConfig,
            this.providerCatalogDispatchService.supportsOsImageSelection(provider),
          ),
        };
        const provisioned = await this.provisioningDispatchService.provision(provider, provisioningConfig, credentials);

        provisionedServerId = provisioned?.serverId;

        if (provisioned?.serverId) {
          await this.subscriptionItemsRepository.updateProviderReference(baseItem.id, provisioned.serverId);
          await this.subscriptionItemsRepository.updateProvisioningStatus(baseItem.id, 'active');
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

          if (publicIp) {
            try {
              await this.serviceHostnameDnsService.createHostnameRecord(baseItem.id, hostname, publicIp, dnsTarget);
            } catch (dnsError) {
              this.logger.warn(
                `DNS record creation failed for ${hostname}, server provisioned with IP ${publicIp}: ${(dnsError as Error).message}`,
              );
            }
          }
        }
      } catch (error) {
        if (hostname) {
          try {
            await this.hostnameReservationService.releaseHostname(baseItem.id);
          } catch (releaseError) {
            this.logger.warn(
              `Failed to release hostname after provisioning failure: ${(releaseError as Error).message}`,
            );
          }
        }

        await this.subscriptionItemsRepository.updateProvisioningStatus(baseItem.id, 'failed');

        // Without a server nobody may fetch the payload of this attempt (a retry stores a new one).
        if (!provisionedServerId) {
          await this.scriptDeliveryService?.wipeForItem(baseItem.id);
        }

        // The backorder is retried later: release the goods this attempt reserved (never throws).
        await shop?.onEnded(subscription, { releaseAll: true });
        throw error;
      }
    }

    // Charge prepaid debt only after provisioning succeeds so a failed fulfill does not leave
    // an open position for a server the customer never received.
    if (plan.billInAdvance === true || schedule.oneTime) {
      const createdSubscription = await this.subscriptionsRepository.findByIdOrThrow(subscription.id);

      await this.subscriptionPeriodChargeService.recordOpenPositionForPeriod(
        createdSubscription,
        plan,
        schedule.oneTime ? new Date() : schedule.currentPeriodEnd,
        schedule.currentPeriodStart,
        schedule.currentPeriodEnd,
      );
    }

    await this.setupFees?.record(await this.subscriptionsRepository.findByIdOrThrow(subscription.id));

    const fulfilled = await this.backordersRepository.update(backorderId, { status: BackorderStatus.FULFILLED });

    this.notifications?.publishBackorder('backorder.fulfilled', fulfilled, { subscriptionId: subscription.id });

    return fulfilled;
  }

  async mapToResponse(
    row: BackorderEntity,
    plan?: Awaited<ReturnType<ServicePlansRepository['findByIdOrThrow']>>,
    serviceType?: Awaited<ReturnType<ServiceTypesRepository['findByIdOrThrow']>>,
  ): Promise<BackorderResponseDto> {
    const resolvedPlan = plan ?? (await this.servicePlansRepository.findByIdOrThrow(row.planId));
    const resolvedServiceType =
      serviceType ?? (await this.serviceTypesRepository.findByIdOrThrow(resolvedPlan.serviceTypeId));
    const taxContext = await this.invoiceTaxContextService.resolveForUser(row.userId);
    // A backorder becomes a subscription in the customer's billing currency: price it like a new order in it.
    const currency = normalizeCurrency(await this.customerCurrencyService?.resolve(row.userId));
    const computeOptions = {
      taxTreatment: taxContext.treatment,
      forceChargeNonEuIssuerEuB2b: taxContext.forceChargeNonEuIssuerEuB2b,
    };

    if (currency !== DEFAULT_CURRENCY) {
      return this.toResponse(
        row,
        resolvedPlan.name,
        currency,
        await resolvePeriodTotalPriceInCurrency({
          currency,
          plan: resolvedPlan,
          items: [{ configSnapshot: row.requestedConfigSnapshot ?? {}, serviceType: resolvedServiceType }],
          subscriptionCurrencyPricing: this.subscriptionCurrencyPricing,
          providerServerTypesService: this.providerServerTypesService,
          taxCalculationService: this.taxCalculationService,
          computeOptions,
        }),
      );
    }

    // Display only: no period price when the provider price has no exchange rate (instead of failing the response).
    const periodTotalPrice = await resolvePeriodTotalPrice(
      resolvedPlan,
      this.pricingService,
      this.taxCalculationService,
      this.providerServerTypesService,
      {
        configSnapshot: row.requestedConfigSnapshot,
        serviceType: resolvedServiceType,
        computeOptions,
      },
    ).catch(ignoreProviderPriceUnavailable);

    return this.toResponse(row, resolvedPlan.name, DEFAULT_CURRENCY, periodTotalPrice);
  }

  private toResponse(
    row: BackorderEntity,
    planName: string,
    currency: string,
    periodTotalPrice: number | undefined,
  ): BackorderResponseDto {
    return {
      id: row.id,
      userId: row.userId,
      serviceTypeId: row.serviceTypeId,
      planId: row.planId,
      planName,
      status: row.status,
      failureReason: row.failureReason,
      requestedConfigSnapshot: row.requestedConfigSnapshot ?? {},
      providerErrors: row.providerErrors ?? {},
      preferredAlternatives: row.preferredAlternatives ?? {},
      retryAfter: row.retryAfter,
      periodTotalPrice,
      currency,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }

  async mapManyToResponses(rows: BackorderEntity[]): Promise<BackorderResponseDto[]> {
    if (rows.length === 0) {
      return [];
    }

    const planIds = [...new Set(rows.map((row) => row.planId))];
    const plansByPlanId = new Map<string, Awaited<ReturnType<ServicePlansRepository['findByIdOrThrow']>>>();
    const serviceTypesByPlanId = new Map<string, Awaited<ReturnType<ServiceTypesRepository['findByIdOrThrow']>>>();

    for (const planId of planIds) {
      const plan = await this.servicePlansRepository.findByIdOrThrow(planId);
      const serviceType = await this.serviceTypesRepository.findByIdOrThrow(plan.serviceTypeId);

      plansByPlanId.set(planId, plan);
      serviceTypesByPlanId.set(planId, serviceType);
    }

    return await Promise.all(
      rows.map((row) => this.mapToResponse(row, plansByPlanId.get(row.planId), serviceTypesByPlanId.get(row.planId))),
    );
  }
}
