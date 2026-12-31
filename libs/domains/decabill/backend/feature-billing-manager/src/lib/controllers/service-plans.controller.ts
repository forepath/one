import { randomUUID } from 'crypto';

import { RequireScopes, UserRole, UsersRoles } from '@forepath/identity/backend';
import { getTenantIdOrDefault } from '@forepath/shared/backend';
import { normalizeDiskSizeGb } from '@forepath/shared/backend/util-cloud-providers';
import { DEFAULT_CURRENCY, normalizeCurrency } from '@forepath/shared/shared/util-currency';
import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Logger,
  NotFoundException,
  Optional,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
} from '@nestjs/common';

import {
  normalizeCustomerCloudAccountMode,
  normalizeCustomerCloudPricingMode,
} from '../cloud-accounts/constants/customer-cloud.constants';
import {
  CustomerCloudAccountMode,
  CustomerCloudPricingMode,
} from '../cloud-accounts/constants/customer-cloud.constants';
import { CustomerCloudCatalogSettingsService } from '../cloud-accounts/services/customer-cloud-catalog-settings.service';
import { customerCloudPlanPricingView } from '../cloud-accounts/utils/customer-cloud-pricing.utils';
import { CatalogPriceTargetType } from '../constants/catalog-price.constants';
import { fromApiServiceTypeId, isNoneServiceTypeId, toApiServiceTypeId } from '../constants/service-type-id.constants';
import { TaxCategory } from '../constants/tax-category.constants';
import { PlanAddonOptionDto } from '../dto/addon-response.dto';
import { CreateServicePlanDto } from '../dto/create-service-plan.dto';
import type { CustomerPricedAttachedMeterDto } from '../dto/customer-pricing.dto';
import { mapDocumentTermsToResponse, mapEffectiveDocumentTermsToResponse } from '../dto/document-terms.dto';
import { AttachedMeterResponseDto } from '../dto/meter-response.dto';
import { AttachMeterDto, UpdateAttachedMeterDto } from '../dto/meter.dto';
import { OrderProvisioningOptionDto } from '../dto/order-provisioning-option.dto';
import { ScriptOrderFieldDto } from '../dto/script-response.dto';
import { ServicePlanInventoryArticleDto } from '../dto/service-plan-inventory-article.dto';
import { ServicePlanResponseDto } from '../dto/service-plan-response.dto';
import { UpdateServicePlanDto } from '../dto/update-service-plan.dto';
import type { AddonEntity } from '../entities/addon.entity';
import {
  BillingIntervalType,
  ServicePlanEntity,
  type ServicePlanInventoryArticle,
} from '../entities/service-plan.entity';
import { InventoryArticlesRepository } from '../inventory/repositories/inventory-articles.repository';
import { assertInventoryArticlesExist } from '../inventory/utils/inventory-article-references.util';
import { BillingNotificationPublisher } from '../notifications/billing-notification.publisher';
import {
  PLAN_PRICE_MIGRATE_ENQUEUE,
  type PlanPriceMigrateEnqueuePort,
} from '../queue/plan-price-migrate-enqueue.token';
import { AddonsRepository } from '../repositories/addons.repository';
import { ServicePlansRepository } from '../repositories/service-plans.repository';
import { ServiceTypesRepository } from '../repositories/service-types.repository';
import { SubscriptionsRepository } from '../repositories/subscriptions.repository';
import { AddonChildrenService } from '../services/addon-children.service';
import { AddonModuleRegistryService } from '../services/addon-module-registry.service';
import { AddonService } from '../services/addon.service';
import { BillingDocumentTermsConfigService } from '../services/billing-document-terms-config.service';
import {
  CatalogPriceViewsService,
  sameCatalogPrices,
  type CatalogPriceViews,
} from '../services/catalog-price-views.service';
import { CatalogPricesService } from '../services/catalog-prices.service';
import { CustomerCatalogPricingService } from '../services/customer-catalog-pricing.service';
import { MeterService } from '../services/meter.service';
import { PlanBaseCurrencyService } from '../services/plan-base-currency.service';
import { DISK_SIZE_CONFIG_KEY } from '../services/plan-infrastructure-price.service';
import { PlanOsImageValidationService } from '../services/plan-os-image-validation.service';
import { PricingService } from '../services/pricing.service';
import { ProviderRegistryService } from '../services/provider-registry.service';
import { ScriptService } from '../services/script.service';
import { StartRatesAdminService } from '../services/start-rates-admin.service';
import { NO_START_RATES, StartRatesService } from '../services/start-rates.service';
import { WithdrawalPolicyService } from '../services/withdrawal-policy.service';
import { OrderHandling, ServicePlanArticleMode } from '../shop/constants/shop.constants';
import { ServicePlanImagesService } from '../shop/services/service-plan-images.service';
import { planShipsGoods } from '../shop/services/shop-catalog.service';
import { expandAddonSelection } from '../utils/addon-children.utils';
import { isAddonCompatibleWithProvider } from '../utils/addon-compatibility.utils';
import type { RequestWithUser } from '../utils/billing-access.utils';
import {
  documentTermsLayerFromFields,
  hasDeliveryTermsInput,
  normalizeDeliveryTermsInput,
  normalizePaymentDueDaysInput,
  toDeliveryTermsColumns,
} from '../utils/document-terms.utils';
import { assertDomainPlanBilling } from '../utils/domain-plan.utils';
import {
  canViewInternalPricing,
  customerVisibleProviderConfigDefaults,
} from '../utils/internal-pricing-visibility.util';
import {
  allowedOsImagesEqual,
  normalizeAllowedOsImages,
  normalizeOsImageProviderConfigDefaults,
  validateAllowedOsImages,
} from '../utils/os-image.utils';
import {
  parsePlanAllowedAddonIds,
  parsePlanMandatoryAddonIds,
  reconcilePlanAddonIdLists,
} from '../utils/plan-addons.utils';
import {
  commercialPricingFieldsChanged,
  frozenPricingOf,
  snapshotCommercialPricing,
} from '../utils/plan-commercial-pricing.utils';
import { isPostgresForeignKeyViolation } from '../utils/postgres-foreign-key-violation.util';
import { isPlanOrderable, usablePlanProviders } from '../utils/provider-availability.utils';
import { effectiveSchemaSupportsLocationSelection } from '../utils/provider-location.utils';
import {
  allowedProvidersEqual,
  normalizeAllowedProviders,
  resolveServiceTypeAllowedProviders,
} from '../utils/provider-selection.utils';
import {
  effectiveSchemaSupportsServerTypeSelection,
  normalizeAllowedServerTypes,
} from '../utils/provider-server-type.utils';
import {
  normalizePlanProviderConfigDefaults,
  resolvePlanProvisioningOptions,
} from '../utils/scripts/plan-provisioning-options.utils';
import { serviceKindOf, type ServiceKind } from '../utils/service-kind.utils';

/** Plans whose customer cloud subscriptions have their own prices. */
function hasCustomCustomerCloudPricing(plan: ServicePlanEntity): boolean {
  return (
    normalizeCustomerCloudAccountMode(plan.customerCloudAccountMode) !== CustomerCloudAccountMode.PROHIBITED &&
    normalizeCustomerCloudPricingMode(plan.customerCloudPricingMode) === CustomerCloudPricingMode.CUSTOM
  );
}

@Controller('service-plans')
export class ServicePlansController {
  private readonly logger = new Logger(ServicePlansController.name);

  constructor(
    private readonly servicePlansRepository: ServicePlansRepository,
    private readonly serviceTypesRepository: ServiceTypesRepository,
    private readonly providerRegistry: ProviderRegistryService,
    private readonly scriptService: ScriptService,
    private readonly addonService: AddonService,
    private readonly meterService: MeterService,
    private readonly addonsRepository: AddonsRepository,
    private readonly subscriptionsRepository: SubscriptionsRepository,
    private readonly withdrawalPolicyService: WithdrawalPolicyService,
    private readonly addonModuleRegistry: AddonModuleRegistryService,
    private readonly notificationPublisher: BillingNotificationPublisher,
    private readonly documentTermsConfig: BillingDocumentTermsConfigService,
    @Inject(PLAN_PRICE_MIGRATE_ENQUEUE)
    private readonly planPriceMigrateEnqueue: PlanPriceMigrateEnqueuePort,
    private readonly inventoryArticlesRepository: InventoryArticlesRepository,
    private readonly pricingService: PricingService,
    private readonly catalogPriceViews: CatalogPriceViewsService,
    private readonly customerCatalogPricing: CustomerCatalogPricingService,
    private readonly planBaseCurrency: PlanBaseCurrencyService,
    private readonly catalogPrices: CatalogPricesService,
    private readonly planImages: ServicePlanImagesService,
    private readonly addonChildren: AddonChildrenService,
    @Optional() private readonly planOsImageValidation?: PlanOsImageValidationService,
    @Optional() private readonly customerCloudSettings?: CustomerCloudCatalogSettingsService,
    @Optional() private readonly startRates?: StartRatesService,
    @Optional() private readonly startRatesAdmin?: StartRatesAdminService,
  ) {}

  /** Providers a plan offers: its own allowlist, else every provider of the service type. */
  private async planProvidersFor(serviceTypeId: string, planAllowedProviders: string[]): Promise<string[]> {
    if (planAllowedProviders.length > 0) {
      return planAllowedProviders;
    }

    return resolveServiceTypeAllowedProviders(await this.serviceTypesRepository.findByIdOrThrow(serviceTypeId));
  }

  /**
   * Plan defaults as persisted: reconciled addon lists (add-on modules may react through `onPlanSaved`) and mandatory
   * child addons of allowed addons and provisioning options added to the allowed list.
   */
  private async preparePlanDefaults(
    normalizedDefaultsRaw: Record<string, unknown> | undefined,
    serviceTypeId: string,
  ): Promise<Record<string, unknown>> {
    const diskSizeGb = normalizedDefaultsRaw?.[DISK_SIZE_CONFIG_KEY];

    if (diskSizeGb !== undefined && diskSizeGb !== null) {
      try {
        normalizeDiskSizeGb(diskSizeGb);
      } catch (error) {
        throw new BadRequestException((error as Error).message);
      }
    }

    const osImageDefaults = normalizeOsImageProviderConfigDefaults(normalizedDefaultsRaw ?? {});

    if ('error' in osImageDefaults) {
      throw new BadRequestException(osImageDefaults.error);
    }

    const defaults = reconcilePlanAddonIdLists(
      await this.withDeliveringAddon(osImageDefaults.defaults, await this.serviceKindOfType(serviceTypeId)),
    );

    for (const module of this.addonModuleRegistry.list()) {
      await module.onPlanSaved?.({ providerConfigDefaults: defaults });
    }

    return await this.addonChildren.reconcilePlanDefaults(defaults);
  }

  private async serviceKindOfType(serviceTypeId: string): Promise<ServiceKind> {
    return serviceKindOf(await this.serviceTypesRepository.findByIdOrThrow(serviceTypeId));
  }

  /** Services other than servers are delivered by an add-on, which is part of every plan of that kind. */
  private async withDeliveringAddon(
    defaults: Record<string, unknown>,
    kind: ServiceKind,
  ): Promise<Record<string, unknown>> {
    if (kind === 'server') return defaults;

    const module = this.addonModuleRegistry
      .list()
      .find((candidate) => candidate.ordering && candidate.serviceKinds?.includes(kind));
    const [addon] = module ? await this.addonsRepository.findByModuleKey(module.key) : [];

    if (!addon) throw new BadRequestException('The add-on that delivers this service is not available');

    return {
      ...defaults,
      allowedAddonIds: [...new Set([...parsePlanAllowedAddonIds(defaults), addon.id])],
      mandatoryAddonIds: [...new Set([...parsePlanMandatoryAddonIds(defaults), addon.id])],
    };
  }

  @RequireScopes('catalog:read')
  @Get()
  async list(
    @Query('limit', new ParseIntPipe({ optional: true })) limit?: number,
    @Query('offset', new ParseIntPipe({ optional: true })) offset?: number,
    @Query('serviceTypeId') serviceTypeId?: string,
    @Query('search') search?: string,
    @Req() req?: RequestWithUser,
  ): Promise<ServicePlanResponseDto[]> {
    const internal = canViewInternalPricing(req);
    // Customers only see plans they can order; deactivated plans stay visible to admins, managers and the API key.
    let rows = await this.servicePlansRepository.findAll(limit ?? 10, offset ?? 0, search, { activeOnly: !internal });

    if (serviceTypeId !== undefined) {
      const dbTypeId = isNoneServiceTypeId(serviceTypeId) ? null : serviceTypeId.trim();

      rows = rows.filter((row) => row.serviceTypeId === dbTypeId);
    }

    const views = internal ? await this.priceViews(rows) : undefined;
    const responses = await this.withImages(
      await Promise.all(rows.map((row) => this.mapToResponse(row, internal, views?.get(row.id)))),
      rows,
    );

    return await this.withCustomerCurrency(responses, rows, req);
  }

  @RequireScopes('catalog:read')
  @Get(':id/order-provisioning-options')
  async listOrderProvisioningOptions(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
  ): Promise<OrderProvisioningOptionDto[]> {
    const row = await this.servicePlansRepository.findByIdOrThrow(id);

    if (!row.serviceTypeId) {
      return [];
    }

    return this.scriptService.buildOrderProvisioningOptions(row.providerConfigDefaults ?? {});
  }

  @RequireScopes('catalog:read')
  @Get(':id/meters')
  async listPlanMeters(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Req() req?: RequestWithUser,
  ): Promise<Array<AttachedMeterResponseDto | CustomerPricedAttachedMeterDto>> {
    const plan = await this.servicePlansRepository.findByIdOrThrow(id);
    const meters = await this.meterService.listEffectivePlanMeters(id, plan.serviceTypeId);

    if (canViewInternalPricing(req)) {
      return meters;
    }

    // Customers: unit prices in their billing currency (EUR unchanged).
    return await this.customerCatalogPricing.priceAttachedMeters(
      meters,
      { kind: 'plan', planId: id, serviceTypeId: plan.serviceTypeId },
      await this.customerCatalogPricing.currencyForRequest(req),
    );
  }

  @RequireScopes('catalog:admin')
  @Post(':id/meters')
  @UsersRoles(UserRole.ADMIN, UserRole.MANAGER)
  async attachPlanMeter(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() dto: AttachMeterDto,
  ): Promise<AttachedMeterResponseDto> {
    await this.servicePlansRepository.findByIdOrThrow(id);

    return await this.meterService.applyCustomerCloudOverride(
      'service_plan',
      await this.meterService.attachPlanMeter(id, dto.meterId, dto.unitPriceNet, dto.includedUsage, dto.prices),
      dto,
    );
  }

  @RequireScopes('catalog:admin')
  @Post(':id/meters/:meterId')
  @UsersRoles(UserRole.ADMIN, UserRole.MANAGER)
  async updatePlanMeter(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Param('meterId', new ParseUUIDPipe({ version: '4' })) meterId: string,
    @Body() dto: UpdateAttachedMeterDto,
  ): Promise<AttachedMeterResponseDto> {
    await this.servicePlansRepository.findByIdOrThrow(id);

    return await this.meterService.applyCustomerCloudOverride(
      'service_plan',
      await this.meterService.updatePlanMeter(id, meterId, dto.unitPriceNet, dto.includedUsage, dto.prices),
      dto,
    );
  }

  @RequireScopes('catalog:admin')
  @Delete(':id/meters/:meterId')
  @UsersRoles(UserRole.ADMIN, UserRole.MANAGER)
  @HttpCode(HttpStatus.NO_CONTENT)
  async detachPlanMeter(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Param('meterId', new ParseUUIDPipe({ version: '4' })) meterId: string,
  ): Promise<void> {
    await this.servicePlansRepository.findByIdOrThrow(id);
    await this.meterService.detachPlanMeter(id, meterId);
  }

  @RequireScopes('catalog:read')
  @Get(':id/addons')
  async listOrderAddons(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Query('provider') provider?: string,
    @Req() req?: RequestWithUser,
  ): Promise<PlanAddonOptionDto[]> {
    const plan = await this.servicePlansRepository.findByIdOrThrow(id);

    if (!plan.serviceTypeId) {
      return [];
    }

    const serviceType = await this.serviceTypesRepository.findByIdOrThrow(plan.serviceTypeId);
    const filterProvider =
      typeof provider === 'string' && provider.trim()
        ? provider.trim()
        : (resolveServiceTypeAllowedProviders(serviceType)[0] ?? serviceType.provider ?? null);

    if (!filterProvider || !this.addonService.providerSupportsAddons(filterProvider)) {
      return [];
    }

    const allowedIds = parsePlanAllowedAddonIds(plan.providerConfigDefaults);
    const mandatoryIds = new Set(parsePlanMandatoryAddonIds(plan.providerConfigDefaults));
    // Mandatory children of allowed addons and of the plan's provisioning options are orderable as children only.
    const provisioningChildIds: string[] = [];

    for (const option of resolvePlanProvisioningOptions(plan.providerConfigDefaults)) {
      for (const link of await this.addonChildren.childLinksForProvisioningOption(option)) {
        if (link.mandatory || allowedIds.includes(link.addonId)) {
          provisioningChildIds.push(link.addonId);
        }
      }
    }

    if (allowedIds.length === 0 && provisioningChildIds.length === 0) {
      return [];
    }

    const { childrenOf, addons: graph } = await this.addonChildren.buildChildResolver([
      ...allowedIds,
      ...provisioningChildIds,
    ]);
    const expanded = expandAddonSelection({
      roots: [...allowedIds, ...provisioningChildIds].map((addonId) => ({ addonId, mandatory: false })),
      requestedIds: allowedIds,
      allowedIds,
      childrenOf,
    });
    const allowedSet = new Set(allowedIds);
    const compatible = expanded.addonIds
      .map((addonId) => graph.get(addonId))
      .filter((addon): addon is AddonEntity => addon !== undefined && addon.isActive)
      .filter((addon) => isAddonCompatibleWithProvider(addon, filterProvider));
    // Customers see prices in their billing currency; admins the canonical EUR catalog prices.
    const internal = canViewInternalPricing(req);
    const currency = await this.customerCatalogPricing.currencyForRequest(req);
    const basePrices = await this.customerCatalogPricing.addonBasePrices(compatible, currency);

    return await Promise.all(
      compatible.map(async (addon) => {
        const basePrice = basePrices.get(addon.id);
        const meters = await this.meterService.listAddonMeters(addon.id);
        const startRates =
          (await this.startRates?.addon(addon, plan, { currency, allowMissing: true })) ?? NO_START_RATES;

        return {
          id: addon.id,
          key: addon.key,
          name: addon.name,
          description: addon.description ?? null,
          implementationType: addon.implementationType,
          basePrice: basePrice ?? null,
          priceIntervalType: addon.priceIntervalType ?? null,
          priceIntervalValue: addon.priceIntervalValue ?? null,
          periodPrice: this.customerCatalogPricing.addonPeriodPrice(addon, plan, basePrice, currency),
          setupNet: startRates.setupNet,
          firstPeriodPrice: startRates.firstPeriodNet,
          currency,
          ...(basePrice === undefined ? { priceUnavailable: true } : {}),
          orderFields: this.addonService.getOrderFieldsForAddon(addon),
          meters: internal
            ? meters
            : await this.customerCatalogPricing.priceAttachedMeters(
                meters,
                { kind: 'addon', addonId: addon.id },
                currency,
              ),
          mandatory: mandatoryIds.has(addon.id),
          childAddons: childrenOf(addon.id).map((link) => ({
            addonId: link.addonId,
            mandatory: link.mandatory,
            ...(link.dependency ? { dependency: true } : {}),
          })),
          ...(allowedSet.has(addon.id) ? {} : { onlyAsChild: true }),
          compatibleProviders: addon.compatibleProviders ?? [],
          compatibleOsImages: addon.compatibleOsImages ?? [],
        };
      }),
    );
  }

  @RequireScopes('catalog:read')
  @Get(':id/scripts/:scriptId/order-fields')
  async getScriptOrderFields(
    @Param('id', new ParseUUIDPipe({ version: '4' })) planId: string,
    @Param('scriptId', new ParseUUIDPipe({ version: '4' })) scriptId: string,
  ): Promise<ScriptOrderFieldDto[]> {
    const plan = await this.servicePlansRepository.findByIdOrThrow(planId);

    if (!plan.serviceTypeId) {
      return [];
    }

    return this.scriptService.getOrderFieldsForPlan(planId, scriptId);
  }

  @RequireScopes('catalog:read')
  @Get(':id')
  async get(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Req() req?: RequestWithUser,
  ): Promise<ServicePlanResponseDto> {
    const row = await this.servicePlansRepository.findByIdOrThrow(id);
    const internal = canViewInternalPricing(req);

    // Same message as an unknown id: customers cannot tell deactivated plans apart from missing ones.
    if (!internal && !row.isActive) {
      throw new NotFoundException(`Service plan with ID ${id} not found`);
    }

    const [response] = await this.withCustomerCurrency(
      await this.withImages([await this.mapToResponse(row, internal)], [row]),
      [row],
      req,
    );

    return response;
  }

  @RequireScopes('catalog:admin')
  @Post()
  @UsersRoles(UserRole.ADMIN, UserRole.MANAGER)
  async create(@Body() dto: CreateServicePlanDto): Promise<ServicePlanResponseDto> {
    const dbServiceTypeId = fromApiServiceTypeId(dto.serviceTypeId);
    const isNone = dbServiceTypeId == null;

    this.catalogPriceViews.validateInput(CatalogPriceTargetType.SERVICE_PLAN, dto.prices, dto.baseCurrency);

    if (isNone) {
      this.assertNonePlanConstraints(dto);
    } else {
      await this.assertAllowLocationAllowed(dbServiceTypeId, dto.allowCustomerLocationSelection === true);
      await this.assertAllowServerTypeAllowed(
        dbServiceTypeId,
        dto.allowCustomerServerTypeSelection === true,
        dto.allowedServerTypes,
      );

      if ((await this.serviceKindOfType(dbServiceTypeId)) === 'domain') assertDomainPlanBilling(dto);
    }

    const normalizedDefaultsRaw = isNone ? {} : normalizePlanProviderConfigDefaults(dto.providerConfigDefaults);
    const normalizedDefaults = isNone
      ? {}
      : await this.preparePlanDefaults(normalizedDefaultsRaw, dbServiceTypeId as string);
    const allowCustomerServerTypeSelection = isNone ? false : dto.allowCustomerServerTypeSelection === true;
    const allowedServerTypes = allowCustomerServerTypeSelection
      ? normalizeAllowedServerTypes(dto.allowedServerTypes)
      : [];
    const allowCustomerProviderSelection = isNone ? false : dto.allowCustomerProviderSelection === true;
    const allowedProviders = isNone
      ? []
      : await this.resolvePlanProvidersForPersist(
          dbServiceTypeId as string,
          allowCustomerProviderSelection,
          dto.allowedProviders,
        );
    const allowCustomerOsImageSelection = isNone ? false : dto.allowCustomerOsImageSelection === true;
    const allowedOsImages = allowCustomerOsImageSelection
      ? this.normalizeAllowedOsImagesInput(dto.allowedOsImages)
      : [];
    const customerCloudColumns =
      (await this.customerCloudSettings?.resolvePlanColumns({
        dto,
        isNone,
        planProviders: isNone ? [] : await this.planProvidersFor(dbServiceTypeId as string, allowedProviders),
        baseCurrency: normalizeCurrency(dto.baseCurrency),
      })) ?? {};

    if (!isNone && dbServiceTypeId) {
      await this.scriptService.assertActiveConfigForPlanDefaults(dbServiceTypeId, normalizedDefaults);
      await this.addonService.assertAllowedAddonIdsForPlan(
        dbServiceTypeId,
        parsePlanAllowedAddonIds(normalizedDefaults),
        parsePlanMandatoryAddonIds(normalizedDefaults),
      );
      await this.planOsImageValidation?.assertPlan({
        serviceTypeId: dbServiceTypeId,
        allowCustomerOsImageSelection,
        allowedOsImages,
        providerConfigDefaults: normalizedDefaults,
        allowCustomerProviderSelection,
        allowedProviders,
      });
    }

    assertOneTimePlanWithoutAddons(dto.billingIntervalType, normalizedDefaults);

    // Entered in the base currency; the canonical EUR columns are derived at today's rate.
    const priceColumns = await this.planBaseCurrency.resolve({
      ...dto,
      autoRecalculatePriceDaily: isNone ? false : dto.autoRecalculatePriceDaily,
    });
    const startRateColumns =
      (await this.startRatesAdmin?.resolveColumns({
        owner: 'plan',
        dto: dto.startRates ?? {},
        baseCurrency: priceColumns.baseCurrency,
        billingIntervalType: dto.billingIntervalType,
      })) ?? {};
    const row = await this.servicePlansRepository.create({
      serviceTypeId: dbServiceTypeId,
      tenantId: getTenantIdOrDefault(),
      name: dto.name,
      description: dto.description,
      billingIntervalType: dto.billingIntervalType,
      billingIntervalValue: dto.billingIntervalValue,
      billingDayOfMonth: dto.billingDayOfMonth,
      cancelAtPeriodEnd: dto.cancelAtPeriodEnd ?? true,
      billInAdvance: dto.billInAdvance ?? false,
      autoRecalculatePriceDaily: isNone ? false : (dto.autoRecalculatePriceDaily ?? false),
      minCommitmentDays: dto.minCommitmentDays ?? 0,
      noticeDays: dto.noticeDays ?? 0,
      basePrice: dto.basePrice,
      marginPercent: dto.marginPercent,
      marginFixed: dto.marginFixed,
      providerConfigDefaults: normalizedDefaults ?? {},
      orderingHighlights: dto.orderingHighlights ?? [],
      allowCustomerLocationSelection: isNone ? false : (dto.allowCustomerLocationSelection ?? false),
      allowCustomerServerTypeSelection,
      allowedServerTypes,
      allowCustomerProviderSelection,
      allowedProviders,
      allowCustomerOsImageSelection,
      allowedOsImages,
      taxCategory: dto.taxCategory ?? TaxCategory.STANDARD,
      inventoryArticles: await this.normalizeInventoryArticles(dto.inventoryArticles),
      paymentDueDays: normalizePaymentDueDaysInput(dto.paymentDueDays),
      ...toDeliveryTermsColumns(normalizeDeliveryTermsInput(dto)),
      isActive: dto.isActive ?? true,
      orderHandling: dto.orderHandling ?? OrderHandling.INSTANT,
      ...oneTimeIntervalDefaults(dto.billingIntervalType),
      ...priceColumns,
      ...customerCloudColumns,
      ...startRateColumns,
    });

    this.notificationPublisher.publishServicePlanAllowedProvidersChanged({
      servicePlanId: row.id,
      servicePlanName: row.name,
      tenantId: row.tenantId ?? getTenantIdOrDefault(),
      serviceTypeId: row.serviceTypeId,
      previousAllowCustomerProviderSelection: false,
      previousAllowedProviders: [],
      nextAllowCustomerProviderSelection: allowCustomerProviderSelection,
      nextAllowedProviders: allowedProviders,
    });

    if (allowCustomerOsImageSelection || allowedOsImages.length > 0) {
      this.notificationPublisher.publishServicePlanAllowedOsImagesChanged({
        servicePlanId: row.id,
        servicePlanName: row.name,
        tenantId: row.tenantId ?? getTenantIdOrDefault(),
        serviceTypeId: row.serviceTypeId,
        previousAllowCustomerOsImageSelection: false,
        previousAllowedOsImages: [],
        nextAllowCustomerOsImageSelection: allowCustomerOsImageSelection,
        nextAllowedOsImages: allowedOsImages,
      });
    }

    this.notificationPublisher.publishServicePlan('service_plan.created', row);

    await this.catalogPriceViews.save(CatalogPriceTargetType.SERVICE_PLAN, row.id, dto.prices, row.baseCurrency);
    await this.planBaseCurrency.syncManagedPrice(row);
    await this.customerCloudSettings?.syncPlanPrices(row, dto.customerCloudPrices);
    await this.startRatesAdmin?.syncPrices('plan', row, dto.startRates ?? {});

    const [response] = await this.withImages([await this.mapToResponse(row)], [row]);

    return response;
  }

  @RequireScopes('catalog:admin')
  @Post(':id')
  @UsersRoles(UserRole.ADMIN, UserRole.MANAGER)
  async update(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() dto: UpdateServicePlanDto,
  ): Promise<ServicePlanResponseDto> {
    const existing = await this.servicePlansRepository.findByIdOrThrow(id);
    const isNone = !existing.serviceTypeId;

    if (isNone) {
      this.assertNonePlanUpdateConstraints(dto);
    } else if ((await this.serviceKindOfType(existing.serviceTypeId as string)) === 'domain') {
      assertDomainPlanBilling({
        billingIntervalType: dto.billingIntervalType ?? existing.billingIntervalType,
        billingIntervalValue: dto.billingIntervalValue ?? existing.billingIntervalValue,
        billInAdvance: dto.billInAdvance ?? existing.billInAdvance,
      });
    }

    // One-time and recurring plans bill differently (a once subscription has no next billing date): switching an
    // existing plan between them would stop or break the billing of its subscriptions.
    if (
      dto.billingIntervalType !== undefined &&
      dto.billingIntervalType !== existing.billingIntervalType &&
      (dto.billingIntervalType === BillingIntervalType.ONCE ||
        existing.billingIntervalType === BillingIntervalType.ONCE) &&
      (await this.subscriptionsRepository.countByPlanId(id)) > 0
    ) {
      throw new BadRequestException(
        'A plan with subscriptions cannot switch between a one-time and a recurring interval: create a new plan',
      );
    }

    // Base currency: amounts in the request are in the (new) base currency; from here on dto.basePrice / marginFixed
    // carry the derived EUR values so the change detection and price migration below compare EUR with EUR.
    const baseCurrency = normalizeCurrency(dto.baseCurrency ?? existing.baseCurrency);
    const baseTouched = dto.baseCurrency !== undefined || dto.basePrice !== undefined || dto.marginFixed !== undefined;
    let baseColumns: Partial<ServicePlanEntity> = {};

    if (baseTouched) {
      const keepsBase = baseCurrency === normalizeCurrency(existing.baseCurrency) && baseCurrency !== DEFAULT_CURRENCY;
      const resolved = await this.planBaseCurrency.resolve({
        baseCurrency,
        basePrice:
          dto.basePrice !== undefined
            ? dto.basePrice
            : keepsBase
              ? (existing.baseCurrencyBasePrice ?? null)
              : (existing.basePrice ?? null),
        marginFixed:
          dto.marginFixed !== undefined
            ? dto.marginFixed
            : keepsBase
              ? (existing.baseCurrencyMarginFixed ?? null)
              : (existing.marginFixed ?? null),
        allowCustomerServerTypeSelection:
          dto.allowCustomerServerTypeSelection ?? existing.allowCustomerServerTypeSelection,
        autoRecalculatePriceDaily: dto.autoRecalculatePriceDaily ?? existing.autoRecalculatePriceDaily,
      });

      dto.basePrice = resolved.basePrice;
      dto.marginFixed = resolved.marginFixed;
      baseColumns = {
        baseCurrency: resolved.baseCurrency,
        baseCurrencyBasePrice: resolved.baseCurrencyBasePrice,
        baseCurrencyMarginFixed: resolved.baseCurrencyMarginFixed,
      };
    } else if (
      baseCurrency !== DEFAULT_CURRENCY &&
      (dto.allowCustomerServerTypeSelection === true || dto.autoRecalculatePriceDaily === true)
    ) {
      throw new BadRequestException('Plans priced by the provider stay in EUR');
    }

    const nextPrices = this.catalogPriceViews.validateInput(
      CatalogPriceTargetType.SERVICE_PLAN,
      dto.prices,
      baseCurrency,
    );
    // The managed row of a (previous or new) base currency is never part of the submitted prices: leave it out of the
    // comparison, else every save with prices looks like a price change (and may queue a price migration).
    const managedCurrencies = new Set([normalizeCurrency(existing.baseCurrency ?? DEFAULT_CURRENCY), baseCurrency]);
    const previousPrices =
      dto.prices !== undefined
        ? (await this.catalogPriceViews.forTarget(CatalogPriceTargetType.SERVICE_PLAN, id, null, [])).prices.filter(
            (price) => !managedCurrencies.has(normalizeCurrency(price.currency)),
          )
        : [];
    const currencyPricesChanged = dto.prices !== undefined && !sameCatalogPrices(previousPrices, nextPrices);

    if (!isNone && existing.serviceTypeId) {
      if (dto.allowCustomerLocationSelection === true) {
        await this.assertAllowLocationAllowed(existing.serviceTypeId, true);
      }

      if (dto.allowCustomerServerTypeSelection === true) {
        await this.assertAllowServerTypeAllowed(
          existing.serviceTypeId,
          true,
          dto.allowedServerTypes ?? existing.allowedServerTypes,
        );
      }
    }

    const allowCustomerServerTypeSelection = isNone
      ? false
      : dto.allowCustomerServerTypeSelection !== undefined
        ? dto.allowCustomerServerTypeSelection === true
        : existing.allowCustomerServerTypeSelection === true;
    const allowedServerTypes = isNone
      ? []
      : dto.allowedServerTypes !== undefined
        ? allowCustomerServerTypeSelection
          ? normalizeAllowedServerTypes(dto.allowedServerTypes)
          : []
        : allowCustomerServerTypeSelection
          ? normalizeAllowedServerTypes(existing.allowedServerTypes)
          : [];
    const allowCustomerProviderSelection = isNone
      ? false
      : dto.allowCustomerProviderSelection !== undefined
        ? dto.allowCustomerProviderSelection === true
        : existing.allowCustomerProviderSelection === true;
    const providerSelectionTouched =
      dto.allowCustomerProviderSelection !== undefined || dto.allowedProviders !== undefined || isNone;
    const allowedProviders = isNone
      ? []
      : providerSelectionTouched
        ? await this.resolvePlanProvidersForPersist(
            existing.serviceTypeId as string,
            allowCustomerProviderSelection,
            dto.allowedProviders !== undefined ? dto.allowedProviders : existing.allowedProviders,
          )
        : normalizeAllowedProviders(existing.allowedProviders);
    const allowCustomerOsImageSelection = isNone
      ? false
      : dto.allowCustomerOsImageSelection !== undefined
        ? dto.allowCustomerOsImageSelection === true
        : existing.allowCustomerOsImageSelection === true;
    const osImageSelectionTouched =
      dto.allowCustomerOsImageSelection !== undefined || dto.allowedOsImages !== undefined || isNone;
    const allowedOsImages = !allowCustomerOsImageSelection
      ? []
      : dto.allowedOsImages !== undefined
        ? this.normalizeAllowedOsImagesInput(dto.allowedOsImages)
        : normalizeAllowedOsImages(existing.allowedOsImages);
    // Customer cloud settings (amounts converted to EUR before the price change detection below).
    const customerCloudColumns =
      (await this.customerCloudSettings?.resolvePlanColumns({
        dto,
        existing,
        isNone,
        planProviders: isNone ? [] : await this.planProvidersFor(existing.serviceTypeId as string, allowedProviders),
        baseCurrency,
      })) ?? {};
    const startRateColumns =
      (await this.startRatesAdmin?.resolveColumns({
        owner: 'plan',
        dto: dto.startRates ?? {},
        existing,
        baseCurrency,
        billingIntervalType: dto.billingIntervalType ?? existing.billingIntervalType,
      })) ?? {};
    // Prepared once (add-on modules react to it through `onPlanSaved`): validated below and persisted as is.
    const preparedDefaults =
      dto.providerConfigDefaults !== undefined && !isNone
        ? await this.preparePlanDefaults(
            normalizePlanProviderConfigDefaults(dto.providerConfigDefaults),
            existing.serviceTypeId as string,
          )
        : undefined;

    if (!isNone && existing.serviceTypeId && preparedDefaults !== undefined) {
      const normalizedDefaults = preparedDefaults;

      await this.scriptService.assertActiveConfigForPlanDefaults(existing.serviceTypeId, normalizedDefaults);
      await this.addonService.assertAllowedAddonIdsForPlan(
        existing.serviceTypeId,
        parsePlanAllowedAddonIds(normalizedDefaults),
        parsePlanMandatoryAddonIds(normalizedDefaults),
      );
    }

    if (
      !isNone &&
      existing.serviceTypeId &&
      (dto.providerConfigDefaults !== undefined || osImageSelectionTouched || providerSelectionTouched)
    ) {
      await this.planOsImageValidation?.assertPlan({
        serviceTypeId: existing.serviceTypeId,
        allowCustomerOsImageSelection,
        allowedOsImages,
        providerConfigDefaults: preparedDefaults ?? existing.providerConfigDefaults,
        allowCustomerProviderSelection,
        allowedProviders,
      });
    }

    // Explicit currency prices are commercial pricing too: changing them may migrate subscriptions in that currency.
    const pricingChanged = commercialPricingFieldsChanged(existing, dto);
    const shouldMigrate =
      dto.migrateExistingSubscriptions === true &&
      (pricingChanged || currencyPricesChanged || (await this.subscriptionsRepository.hasFrozenPricing(id)));

    if (pricingChanged) {
      // Subscriptions keep their price until (and unless) the migration job moves them, with settlement and notice.
      await this.subscriptionsRepository.freezePricing(id, frozenPricingOf(existing));
    }

    const previousPricing = shouldMigrate ? snapshotCommercialPricing(existing) : null;
    // Only assign defined DTO fields — Object.assign + TypeORM save would otherwise persist `undefined` as NULL
    // and wipe commercial pricing on partial admin updates (e.g. marginFixed-only + migrateExistingSubscriptions).
    let providerConfigDefaultsUpdate: Record<string, unknown> | undefined;

    if (dto.providerConfigDefaults !== undefined) {
      if (isNone) {
        providerConfigDefaultsUpdate = {};
      } else {
        providerConfigDefaultsUpdate = preparedDefaults;
      }
    }

    const deliveryTermsUpdate = hasDeliveryTermsInput(dto)
      ? toDeliveryTermsColumns(
          normalizeDeliveryTermsInput({
            deliveryTermsCode: dto.deliveryTermsCode !== undefined ? dto.deliveryTermsCode : existing.deliveryTermsCode,
            deliveryTermsPlace:
              dto.deliveryTermsPlace !== undefined ? dto.deliveryTermsPlace : existing.deliveryTermsPlace,
            deliveryTermsText: dto.deliveryTermsText !== undefined ? dto.deliveryTermsText : existing.deliveryTermsText,
          }),
        )
      : {};

    assertOneTimePlanWithoutAddons(
      dto.billingIntervalType ?? existing.billingIntervalType,
      providerConfigDefaultsUpdate ?? existing.providerConfigDefaults,
    );

    const row = await this.servicePlansRepository.update(id, {
      ...(dto.name !== undefined ? { name: dto.name } : {}),
      ...(dto.description !== undefined ? { description: dto.description } : {}),
      ...(dto.billingIntervalType !== undefined ? { billingIntervalType: dto.billingIntervalType } : {}),
      ...(dto.billingIntervalValue !== undefined ? { billingIntervalValue: dto.billingIntervalValue } : {}),
      ...(dto.billingDayOfMonth !== undefined ? { billingDayOfMonth: dto.billingDayOfMonth } : {}),
      ...(dto.cancelAtPeriodEnd !== undefined ? { cancelAtPeriodEnd: dto.cancelAtPeriodEnd } : {}),
      ...(dto.billInAdvance !== undefined ? { billInAdvance: dto.billInAdvance } : {}),
      ...(dto.autoRecalculatePriceDaily !== undefined
        ? { autoRecalculatePriceDaily: isNone ? false : dto.autoRecalculatePriceDaily }
        : {}),
      ...(dto.minCommitmentDays !== undefined ? { minCommitmentDays: dto.minCommitmentDays } : {}),
      ...(dto.noticeDays !== undefined ? { noticeDays: dto.noticeDays } : {}),
      ...(dto.basePrice !== undefined ? { basePrice: dto.basePrice } : {}),
      ...(dto.marginPercent !== undefined ? { marginPercent: dto.marginPercent } : {}),
      ...(dto.marginFixed !== undefined ? { marginFixed: dto.marginFixed } : {}),
      ...(providerConfigDefaultsUpdate !== undefined
        ? {
            providerConfigDefaults: providerConfigDefaultsUpdate,
          }
        : {}),
      ...(dto.orderingHighlights !== undefined ? { orderingHighlights: dto.orderingHighlights } : {}),
      ...(dto.allowCustomerLocationSelection !== undefined
        ? { allowCustomerLocationSelection: isNone ? false : dto.allowCustomerLocationSelection }
        : {}),
      ...(dto.allowCustomerServerTypeSelection !== undefined || isNone ? { allowCustomerServerTypeSelection } : {}),
      ...(dto.allowedServerTypes !== undefined || dto.allowCustomerServerTypeSelection !== undefined || isNone
        ? { allowedServerTypes }
        : {}),
      ...(dto.allowCustomerProviderSelection !== undefined || isNone ? { allowCustomerProviderSelection } : {}),
      ...(providerSelectionTouched ? { allowedProviders } : {}),
      ...(osImageSelectionTouched ? { allowCustomerOsImageSelection, allowedOsImages } : {}),
      ...(dto.taxCategory !== undefined ? { taxCategory: dto.taxCategory } : {}),
      ...(dto.inventoryArticles !== undefined
        ? { inventoryArticles: await this.normalizeInventoryArticles(dto.inventoryArticles) }
        : {}),
      ...(dto.paymentDueDays !== undefined ? { paymentDueDays: normalizePaymentDueDaysInput(dto.paymentDueDays) } : {}),
      ...deliveryTermsUpdate,
      ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
      ...(dto.orderHandling !== undefined ? { orderHandling: dto.orderHandling } : {}),
      ...baseColumns,
      ...customerCloudColumns,
      ...startRateColumns,
      // One-time plans: the recurring settings are reset whatever the request sends.
      ...oneTimeIntervalDefaults(dto.billingIntervalType ?? existing.billingIntervalType),
    });
    const previousAllowCustomerProviderSelection = existing.allowCustomerProviderSelection === true;
    const previousAllowedProviders = normalizeAllowedProviders(existing.allowedProviders);
    const selectionFieldsTouched =
      dto.allowCustomerProviderSelection !== undefined || dto.allowedProviders !== undefined || isNone;
    const selectionChanged =
      selectionFieldsTouched &&
      (previousAllowCustomerProviderSelection !== allowCustomerProviderSelection ||
        !allowedProvidersEqual(previousAllowedProviders, allowedProviders));

    if (selectionChanged) {
      this.notificationPublisher.publishServicePlanAllowedProvidersChanged({
        servicePlanId: row.id,
        servicePlanName: row.name,
        tenantId: row.tenantId ?? getTenantIdOrDefault(),
        serviceTypeId: row.serviceTypeId,
        previousAllowCustomerProviderSelection,
        previousAllowedProviders,
        nextAllowCustomerProviderSelection: allowCustomerProviderSelection,
        nextAllowedProviders: allowedProviders,
      });
    }

    const previousAllowCustomerOsImageSelection = existing.allowCustomerOsImageSelection === true;
    const previousAllowedOsImages = normalizeAllowedOsImages(existing.allowedOsImages);

    if (
      osImageSelectionTouched &&
      (previousAllowCustomerOsImageSelection !== allowCustomerOsImageSelection ||
        !allowedOsImagesEqual(previousAllowedOsImages, allowedOsImages))
    ) {
      this.notificationPublisher.publishServicePlanAllowedOsImagesChanged({
        servicePlanId: row.id,
        servicePlanName: row.name,
        tenantId: row.tenantId ?? getTenantIdOrDefault(),
        serviceTypeId: row.serviceTypeId,
        previousAllowCustomerOsImageSelection,
        previousAllowedOsImages,
        nextAllowCustomerOsImageSelection: allowCustomerOsImageSelection,
        nextAllowedOsImages: allowedOsImages,
      });
    }

    this.notificationPublisher.publishServicePlan('service_plan.updated', row);

    // Before the migration is enqueued: it prices subscriptions with the new explicit currency prices.
    await this.catalogPriceViews.save(CatalogPriceTargetType.SERVICE_PLAN, id, dto.prices, row.baseCurrency);

    if (
      normalizeCurrency(existing.baseCurrency) !== DEFAULT_CURRENCY &&
      normalizeCurrency(existing.baseCurrency) !== normalizeCurrency(row.baseCurrency) &&
      // An explicit price the admin submitted for the former base currency in this save stays.
      !(dto.prices ?? []).some(
        (price) => normalizeCurrency(price.currency) === normalizeCurrency(existing.baseCurrency),
      )
    ) {
      // The former base currency is derived from EUR again.
      await this.catalogPrices
        .delete(CatalogPriceTargetType.SERVICE_PLAN, id, existing.baseCurrency)
        .catch(() => undefined);
    }

    await this.planBaseCurrency.syncManagedPrice(row);
    await this.customerCloudSettings?.syncPlanPrices(row, dto.customerCloudPrices);
    await this.startRatesAdmin?.syncPrices('plan', row, dto.startRates ?? {}, existing.baseCurrency);

    if (shouldMigrate && previousPricing) {
      const changeId = randomUUID();
      const runDate = new Intl.DateTimeFormat('en-CA', {
        timeZone: process.env.BILLING_PRICE_RECALC_TIMEZONE ?? 'Europe/Berlin',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).format(new Date());

      try {
        await this.planPriceMigrateEnqueue.enqueueUnit({
          tenantId: getTenantIdOrDefault(),
          planId: id,
          changeId,
          runDate,
          previousPricing,
        });
      } catch (error) {
        this.logger.error(`Failed to enqueue plan price migration for service plan ${id}: ${(error as Error).message}`);
      }
    }

    const [response] = await this.withImages([await this.mapToResponse(row)], [row]);

    return response;
  }

  /** Catalog pictures of the plans (one query for all plans of the page). */
  private async withImages(
    responses: ServicePlanResponseDto[],
    rows: ServicePlanEntity[],
  ): Promise<ServicePlanResponseDto[]> {
    const images = await this.planImages.refsFor(rows);

    return responses.map((response) => ({ ...response, images: images.get(response.id) ?? [] }));
  }

  @RequireScopes('catalog:admin')
  @Delete(':id')
  @UsersRoles(UserRole.ADMIN, UserRole.MANAGER)
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@Param('id', new ParseUUIDPipe({ version: '4' })) id: string) {
    const plan = await this.servicePlansRepository.findByIdOrThrow(id);
    const subscriptionCount = await this.subscriptionsRepository.countByPlanId(id);

    if (subscriptionCount > 0) {
      throw new BadRequestException(
        `Service plan is referenced by ${subscriptionCount} subscription(s) and cannot be deleted`,
      );
    }

    const meterLinks = await this.meterService.listPlanMeters(id);

    try {
      await this.servicePlansRepository.delete(id);
    } catch (error: unknown) {
      if (isPostgresForeignKeyViolation(error)) {
        this.logger.warn(`Blocked delete of service plan ${id}: still referenced by subscriptions`);
        throw new BadRequestException('Service plan is referenced by subscriptions and cannot be deleted');
      }

      throw error;
    }

    await this.catalogPriceViews.deleteForTargets(CatalogPriceTargetType.SERVICE_PLAN, [id]);
    await this.startRatesAdmin?.deletePrices('plan', id);
    await this.catalogPriceViews.deleteForTargets(
      CatalogPriceTargetType.SERVICE_PLAN_METER,
      (meterLinks ?? []).map((link) => link.attachmentId),
    );
    this.notificationPublisher.publishServicePlan('service_plan.deleted', { ...plan, id });
  }

  /** Explicit currency prices and effective price per relevant currency of the plans' customer prices. */
  private async priceViews(rows: ServicePlanEntity[]): Promise<Map<string, CatalogPriceViews>> {
    return await this.catalogPriceViews.forTargets(
      CatalogPriceTargetType.SERVICE_PLAN,
      rows.map((row) => ({ targetId: row.id, eurAmount: this.pricingService.calculate(row).totalPrice })),
    );
  }

  /**
   * Sets `currency` on plan responses. Admins (internal pricing) keep the canonical EUR catalog prices; customers get
   * `customerPrice` and the meter unit prices in their billing currency (explicit price, else derived from EUR;
   * `priceUnavailable` without a price in that currency). EUR customers get the unchanged EUR prices.
   */
  private async withCustomerCurrency(
    responses: ServicePlanResponseDto[],
    rows: ServicePlanEntity[],
    req?: RequestWithUser,
  ): Promise<ServicePlanResponseDto[]> {
    if (canViewInternalPricing(req)) {
      return responses.map((response) => ({ ...response, currency: DEFAULT_CURRENCY }));
    }

    const currency = await this.customerCatalogPricing.currencyForRequest(req);
    const prices = await this.customerCatalogPricing.planPrices(
      rows.map((plan) => ({ plan })),
      currency,
    );
    // Customer cloud price set of plans that allow customer cloud accounts with custom pricing (standard = same).
    const customCloudIndexes = rows
      .map((plan, index) => (hasCustomCustomerCloudPricing(plan) ? index : -1))
      .filter((index) => index >= 0);
    const customCloudPrices = customCloudIndexes.length
      ? await this.customerCatalogPricing.planPrices(
          customCloudIndexes.map((index) => ({ plan: customerCloudPlanPricingView(rows[index]) })),
          currency,
        )
      : [];
    const customerCloudPrices = rows.map((_, index) => {
      const position = customCloudIndexes.indexOf(index);

      return position >= 0 ? (customCloudPrices[position] ?? null) : (prices[index] ?? null);
    });

    return await Promise.all(
      responses.map(async (response, index) => {
        const customerPrice = prices[index] ?? null;

        return {
          ...response,
          customerPrice,
          customerCloudCustomerPrice: customerCloudPrices[index] ?? null,
          ...(await this.customerStartRates(rows[index], currency)),
          currency,
          ...(customerPrice === null ? { priceUnavailable: true } : {}),
          meters: await this.customerCatalogPricing.priceAttachedMeters(
            response.meters as AttachedMeterResponseDto[],
            { kind: 'plan', planId: rows[index].id, serviceTypeId: rows[index].serviceTypeId },
            currency,
          ),
        };
      }),
    );
  }

  /**
   * `internal` (admins, static API key) adds the commercial internals: provider base price, margins and per-period
   * articles. Everyone gets `customerPrice`, the final period price the customer pays (before tax).
   */
  private async mapToResponse(
    row: ServicePlanEntity,
    internal = true,
    views?: CatalogPriceViews,
  ): Promise<ServicePlanResponseDto> {
    const serviceType = row.serviceTypeId ? await this.serviceTypesRepository.findByIdOrThrow(row.serviceTypeId) : null;
    const withdrawalPolicy = serviceType
      ? this.withdrawalPolicyService.buildPolicyInfo(serviceType, row.billingIntervalType)
      : this.withdrawalPolicyService.buildPolicyInfo({ disallowStatutoryWithdrawal: false }, row.billingIntervalType);
    const response: ServicePlanResponseDto = {
      id: row.id,
      serviceTypeId: toApiServiceTypeId(row.serviceTypeId),
      serviceKind: serviceKindOf(serviceType),
      name: row.name,
      description: row.description,
      billingIntervalType: row.billingIntervalType,
      billingIntervalValue: row.billingIntervalValue,
      billingDayOfMonth: row.billingDayOfMonth,
      cancelAtPeriodEnd: row.cancelAtPeriodEnd,
      billInAdvance: row.billInAdvance === true,
      autoRecalculatePriceDaily: row.autoRecalculatePriceDaily === true,
      minCommitmentDays: row.minCommitmentDays,
      noticeDays: row.noticeDays,
      basePrice: row.basePrice,
      marginPercent: row.marginPercent,
      marginFixed: row.marginFixed,
      providerConfigDefaults: row.providerConfigDefaults ?? {},
      orderingHighlights: row.orderingHighlights ?? [],
      allowCustomerLocationSelection: row.allowCustomerLocationSelection === true,
      allowCustomerServerTypeSelection: row.allowCustomerServerTypeSelection === true,
      allowedServerTypes: normalizeAllowedServerTypes(row.allowedServerTypes),
      allowCustomerOsImageSelection: row.allowCustomerOsImageSelection === true,
      allowedOsImages: normalizeAllowedOsImages(row.allowedOsImages),
      allowCustomerProviderSelection: row.allowCustomerProviderSelection === true,
      allowedProviders: normalizeAllowedProviders(row.allowedProviders),
      orderableProviders: serviceType ? usablePlanProviders(row, serviceType) : [],
      isOrderable: isPlanOrderable(row, serviceType),
      taxCategory: row.taxCategory ?? TaxCategory.STANDARD,
      inventoryArticles: row.inventoryArticles ?? [],
      orderHandling: row.orderHandling ?? OrderHandling.INSTANT,
      requiresDeliveryAddress: planShipsGoods(row),
      baseCurrency: normalizeCurrency(row.baseCurrency),
      baseCurrencyBasePrice: row.baseCurrencyBasePrice ?? null,
      baseCurrencyMarginFixed: row.baseCurrencyMarginFixed ?? null,
      customerCloudAccountMode: normalizeCustomerCloudAccountMode(row.customerCloudAccountMode),
      customerDnsAccountMode: normalizeCustomerCloudAccountMode(row.customerDnsAccountMode),
      customerCloudPricingMode: normalizeCustomerCloudPricingMode(row.customerCloudPricingMode),
      customerCloudBasePrice: row.customerCloudBasePrice ?? null,
      customerCloudMarginPercent: row.customerCloudMarginPercent ?? null,
      customerCloudMarginFixed: row.customerCloudMarginFixed ?? null,
      customerCloudBaseCurrencyBasePrice: row.customerCloudBaseCurrencyBasePrice ?? null,
      customerCloudBaseCurrencyMarginFixed: row.customerCloudBaseCurrencyMarginFixed ?? null,
      customerCloudCustomerPrice: this.pricingService.calculate(customerCloudPlanPricingView(row)).totalPrice,
      ...mapDocumentTermsToResponse(row),
      effectiveDocumentTerms: mapEffectiveDocumentTermsToResponse(
        this.documentTermsConfig.resolve(documentTermsLayerFromFields(row)),
      ),
      withdrawalPolicy,
      meters: await this.meterService.listEffectivePlanMeters(row.id, row.serviceTypeId),
      isActive: row.isActive,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      customerPrice: this.pricingService.calculate(row).totalPrice,
      ...(await this.customerStartRates(row, DEFAULT_CURRENCY)),
    };

    if (!internal) {
      delete response.basePrice;
      delete response.marginPercent;
      delete response.marginFixed;
      delete response.inventoryArticles;
      delete response.baseCurrencyBasePrice;
      delete response.baseCurrencyMarginFixed;
      delete response.customerCloudBasePrice;
      delete response.customerCloudMarginPercent;
      delete response.customerCloudMarginFixed;
      delete response.customerCloudBaseCurrencyBasePrice;
      delete response.customerCloudBaseCurrencyMarginFixed;
      response.providerConfigDefaults = customerVisibleProviderConfigDefaults(row.providerConfigDefaults);
    }

    if (internal) {
      const priceViews = views ?? (await this.priceViews([row])).get(row.id);

      response.prices = priceViews?.prices ?? [];
      response.currencyPrices = priceViews?.currencyPrices ?? [];
      response.customerCloudPrices = (await this.customerCloudSettings?.planPrices(row.id)) ?? [];
      response.startRates = await this.startRatesAdmin?.response('plan', row);
    }

    return response;
  }

  /** Setup fee and first price of a plan in both price sets. */
  private async customerStartRates(row: ServicePlanEntity, currency: string): Promise<Partial<ServicePlanResponseDto>> {
    const options = { currency, allowMissing: true };
    const standard = (await this.startRates?.plan(row, options)) ?? NO_START_RATES;
    const customerCloud = (await this.startRates?.plan(customerCloudPlanPricingView(row), options)) ?? NO_START_RATES;

    return {
      customerSetupFee: standard.setupNet,
      customerFirstPrice: standard.firstPeriodNet,
      customerCloudCustomerSetupFee: customerCloud.setupNet,
      customerCloudCustomerFirstPrice: customerCloud.firstPeriodNet,
    };
  }

  /** Per-period articles: tenant articles only, one entry per article, null / empty clears. */
  private async normalizeInventoryArticles(
    entries: ServicePlanInventoryArticleDto[] | null | undefined,
  ): Promise<ServicePlanInventoryArticle[] | null> {
    if (!entries || entries.length === 0) {
      return null;
    }

    if (new Set(entries.map((entry) => entry.articleId)).size !== entries.length) {
      throw new BadRequestException('Each article may only be listed once');
    }

    await assertInventoryArticlesExist(
      this.inventoryArticlesRepository,
      entries.map((entry) => entry.articleId),
    );

    return entries.map((entry) => ({
      articleId: entry.articleId,
      quantity: Number(entry.quantity),
      mode: entry.mode ?? ServicePlanArticleMode.PER_PERIOD,
    }));
  }

  private normalizeAllowedOsImagesInput(values: unknown): string[] {
    const error = validateAllowedOsImages(values);

    if (error) {
      throw new BadRequestException(error);
    }

    return normalizeAllowedOsImages(values);
  }

  private assertNonePlanConstraints(dto: CreateServicePlanDto): void {
    if (dto.allowCustomerLocationSelection === true) {
      throw new BadRequestException(
        'allowCustomerLocationSelection is not supported when serviceTypeId is null (no deployment)',
      );
    }

    if (dto.allowCustomerServerTypeSelection === true) {
      throw new BadRequestException(
        'allowCustomerServerTypeSelection is not supported when serviceTypeId is null (no deployment)',
      );
    }

    if (dto.allowCustomerProviderSelection === true) {
      throw new BadRequestException(
        'allowCustomerProviderSelection is not supported when serviceTypeId is null (no deployment)',
      );
    }

    if (dto.allowCustomerOsImageSelection === true) {
      throw new BadRequestException(
        'allowCustomerOsImageSelection is not supported when serviceTypeId is null (no deployment)',
      );
    }

    if (dto.autoRecalculatePriceDaily === true) {
      throw new BadRequestException(
        'autoRecalculatePriceDaily is not supported when serviceTypeId is null (no deployment)',
      );
    }
  }

  private assertNonePlanUpdateConstraints(dto: UpdateServicePlanDto): void {
    if (dto.allowCustomerLocationSelection === true) {
      throw new BadRequestException(
        'allowCustomerLocationSelection is not supported when serviceTypeId is null (no deployment)',
      );
    }

    if (dto.allowCustomerServerTypeSelection === true) {
      throw new BadRequestException(
        'allowCustomerServerTypeSelection is not supported when serviceTypeId is null (no deployment)',
      );
    }

    if (dto.allowCustomerProviderSelection === true) {
      throw new BadRequestException(
        'allowCustomerProviderSelection is not supported when serviceTypeId is null (no deployment)',
      );
    }

    if (dto.allowCustomerOsImageSelection === true) {
      throw new BadRequestException(
        'allowCustomerOsImageSelection is not supported when serviceTypeId is null (no deployment)',
      );
    }

    if (dto.autoRecalculatePriceDaily === true) {
      throw new BadRequestException(
        'autoRecalculatePriceDaily is not supported when serviceTypeId is null (no deployment)',
      );
    }
  }

  private async assertAllowLocationAllowed(serviceTypeId: string, allow: boolean): Promise<void> {
    if (!allow) return;

    const serviceType = await this.serviceTypesRepository.findByIdOrThrow(serviceTypeId);
    const primaryProvider = resolveServiceTypeAllowedProviders(serviceType)[0] ?? serviceType.provider ?? null;
    const providerDetail = primaryProvider
      ? this.providerRegistry.getProviders().find((p) => p.id === primaryProvider)
      : undefined;

    if (!effectiveSchemaSupportsLocationSelection(serviceType.configSchema, providerDetail?.configSchema)) {
      throw new BadRequestException(
        'allowCustomerLocationSelection requires region or location with a string enum on the service type config schema or on the provider registered for this service type',
      );
    }
  }

  private async assertAllowServerTypeAllowed(
    serviceTypeId: string,
    allow: boolean,
    allowedServerTypes: string[] | undefined,
  ): Promise<void> {
    if (!allow) return;

    const serviceType = await this.serviceTypesRepository.findByIdOrThrow(serviceTypeId);
    const primaryProvider = resolveServiceTypeAllowedProviders(serviceType)[0] ?? serviceType.provider ?? null;
    const providerDetail = primaryProvider
      ? this.providerRegistry.getProviders().find((p) => p.id === primaryProvider)
      : undefined;

    if (!effectiveSchemaSupportsServerTypeSelection(serviceType.configSchema, providerDetail?.configSchema)) {
      throw new BadRequestException(
        'allowCustomerServerTypeSelection requires basePriceFromField serverType on the service type config schema or on the provider registered for this service type',
      );
    }

    const normalized = normalizeAllowedServerTypes(allowedServerTypes);

    if (normalized.length === 0) {
      throw new BadRequestException(
        'allowedServerTypes must contain at least one server type when customer selection is enabled',
      );
    }
  }

  /**
   * Validates and normalizes plan allowedProviders for persistence.
   * - Customer selection on: require ≥2 type providers and a subset of ≥2.
   * - Customer selection off + multiple type providers: require exactly one pinned provider.
   * - Customer selection off + single type provider: pin that provider automatically.
   * - No type providers: empty list; customer selection not allowed.
   */
  private async resolvePlanProvidersForPersist(
    serviceTypeId: string,
    allowCustomerProviderSelection: boolean,
    planAllowedProviders: string[] | undefined,
  ): Promise<string[]> {
    const serviceType = await this.serviceTypesRepository.findByIdOrThrow(serviceTypeId);
    const typeAllowed = resolveServiceTypeAllowedProviders(serviceType);
    const normalized = normalizeAllowedProviders(planAllowedProviders).filter((id) => typeAllowed.includes(id));

    if (typeAllowed.length === 0) {
      if (allowCustomerProviderSelection) {
        throw new BadRequestException(
          'allowCustomerProviderSelection requires the service type to have at least two allowed providers',
        );
      }

      return [];
    }

    if (allowCustomerProviderSelection) {
      if (typeAllowed.length < 2) {
        throw new BadRequestException(
          'allowCustomerProviderSelection requires the service type to have at least two allowed providers',
        );
      }

      if (normalized.length < 2) {
        throw new BadRequestException(
          'allowedProviders must contain at least two providers when customer selection is enabled',
        );
      }

      const invalid = normalizeAllowedProviders(planAllowedProviders).filter((id) => !typeAllowed.includes(id));

      if (invalid.length > 0) {
        throw new BadRequestException(
          `allowedProviders must be a subset of the service type allowedProviders (invalid: ${invalid.join(', ')})`,
        );
      }

      return normalized;
    }

    if (typeAllowed.length === 1) {
      return [typeAllowed[0]];
    }

    if (normalized.length !== 1) {
      throw new BadRequestException(
        'allowedProviders must contain exactly one provider when customer selection is disabled and the service type has multiple providers',
      );
    }

    return normalized;
  }
}

/** One-time plans: recurring settings have no meaning and are reset (the console hides them). */
function oneTimeIntervalDefaults(intervalType: BillingIntervalType | undefined): Partial<ServicePlanEntity> {
  if (intervalType !== BillingIntervalType.ONCE) {
    return {};
  }

  return {
    billingIntervalValue: 1,
    billingDayOfMonth: null as unknown as undefined,
    cancelAtPeriodEnd: false,
    billInAdvance: true,
    autoRecalculatePriceDaily: false,
    minCommitmentDays: 0,
    noticeDays: 0,
  };
}

/** Add-ons bill per recurring interval: one-time plans cannot offer them. */
function assertOneTimePlanWithoutAddons(
  intervalType: BillingIntervalType | undefined,
  providerConfigDefaults: Record<string, unknown> | null | undefined,
): void {
  if (
    intervalType === BillingIntervalType.ONCE &&
    (parsePlanAllowedAddonIds(providerConfigDefaults ?? {}).length > 0 ||
      parsePlanMandatoryAddonIds(providerConfigDefaults ?? {}).length > 0)
  ) {
    throw new BadRequestException('One-time plans cannot offer add-ons');
  }
}
