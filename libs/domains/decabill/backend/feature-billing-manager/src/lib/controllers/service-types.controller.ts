import { getUserFromRequest, type RequestWithUser } from '@forepath/decabill/backend/util-billing-access';
import { RequireScopes, SignedIn, UserRole, UsersRoles } from '@forepath/identity/backend';
import { getTenantIdOrDefault } from '@forepath/shared/backend';
import { isPostgresForeignKeyViolation } from '@forepath/shared/backend/util-database';
import { DEFAULT_CURRENCY } from '@forepath/shared/shared/util-currency';
import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Optional,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
} from '@nestjs/common';

import { CUSTOMER_CLOUD_ACCOUNT_CONFIG_KEY } from '../cloud-accounts/constants/customer-cloud.constants';
import { CustomerCloudCredentialsService } from '../cloud-accounts/services/customer-cloud-credentials.service';
import { ignoresInfrastructureBase, planPricingViewFor } from '../cloud-accounts/utils/customer-cloud-pricing.utils';
import { CatalogPriceTargetType } from '../constants/catalog-price.constants';
import { CreateServiceTypeDto } from '../dto/create-service-type.dto';
import { AttachedMeterResponseDto } from '../dto/meter-response.dto';
import { AttachMeterDto, UpdateAttachedMeterDto } from '../dto/meter.dto';
import { OsImageDto } from '../dto/os-image.dto';
import { ProviderDetailDto } from '../dto/provider-detail.dto';
import { ProviderLocationDto } from '../dto/provider-location.dto';
import { ServerTypeDto } from '../dto/server-type.dto';
import { ServiceTypeResponseDto } from '../dto/service-type-response.dto';
import { UpdateServiceTypeDto } from '../dto/update-service-type.dto';
import { ServiceTypeEntity } from '../entities/service-type.entity';
import { BillingNotificationPublisher } from '../notifications/billing-notification.publisher';
import { ServicePlansRepository } from '../repositories/service-plans.repository';
import { ServiceTypesRepository } from '../repositories/service-types.repository';
import { CustomerCatalogPricingService } from '../services/customer-catalog-pricing.service';
import { IntegratedStackRegistryService } from '../services/integrated-stack-registry.service';
import { MeterService } from '../services/meter.service';
import { OsImageSelectionService } from '../services/os-image-selection.service';
import { PlanInfrastructurePriceService } from '../services/plan-infrastructure-price.service';
import { previewPriceVariant } from '../services/plan-pricing-preview.service';
import { PricingService } from '../services/pricing.service';
import { ProviderLocationsService } from '../services/provider-locations.service';
import { ProviderRegistryService } from '../services/provider-registry.service';
import { ProviderServerTypesService } from '../services/provider-server-types.service';
import { withProvisioningServiceEnum } from '../utils/integrated-stack-order.utils';
import { canViewInternalPricing } from '../utils/internal-pricing-visibility.util';
import { isRegionOfProvider } from '../utils/provider-defaults.utils';
import {
  getProvidersEnvDefaultFieldKeys,
  getProvidersEnvDefaultFields,
  hasCompleteProviderCredentials,
  maskProviderDefaultsForResponse,
  normalizeStoredProviderDefaults,
  sanitizeProviderDefaults,
} from '../utils/provider-env-defaults.utils';
import {
  allowedProvidersEqual,
  assertProvidersCompatible,
  normalizeAllowedProviders,
  resolvePrimaryProvider,
  resolveServiceTypeAllowedProviders,
} from '../utils/provider-selection.utils';
import { allowsAnyServerType } from '../utils/provider-server-type.utils';
import { isUsablePrice } from '../utils/server-type-billing.utils';

@SignedIn()
@Controller('service-types')
export class ServiceTypesController {
  constructor(
    private readonly serviceTypesRepository: ServiceTypesRepository,
    private readonly providerRegistry: ProviderRegistryService,
    private readonly providerServerTypesService: ProviderServerTypesService,
    private readonly providerLocationsService: ProviderLocationsService,
    private readonly meterService: MeterService,
    private readonly notificationPublisher: BillingNotificationPublisher,
    private readonly servicePlansRepository: ServicePlansRepository,
    private readonly pricingService: PricingService,
    private readonly customerCatalogPricing: CustomerCatalogPricingService,
    private readonly planPrices: PlanInfrastructurePriceService,
    @Optional() private readonly osImageSelection?: OsImageSelectionService,
    @Optional() private readonly integratedStackRegistry?: IntegratedStackRegistryService,
    @Optional() private readonly cloudCredentials?: CustomerCloudCredentialsService,
  ) {}

  /**
   * Get server types with specs and pricing for a provider (e.g. hetzner).
   * Used by the billing console to show server type dropdown with price and to auto-set base price.
   */
  @RequireScopes('catalog:read')
  @Get('providers/:providerId/server-types')
  async getProviderServerTypes(
    @Param('providerId') providerId: string,
    @Query('serviceTypeId', new ParseUUIDPipe({ version: '4', optional: true })) serviceTypeId?: string,
    @Query('planId', new ParseUUIDPipe({ version: '4', optional: true })) planId?: string,
    @Req() req?: RequestWithUser,
    @Query('region') region?: string,
    @Query('customerCloudAccountId', new ParseUUIDPipe({ version: '4', optional: true }))
    customerCloudAccountId?: string,
  ): Promise<ServerTypeDto[]> {
    const chosenRegion = parseRegion(providerId, region);
    const providerDefaults = await this.catalogDefaults(providerId, serviceTypeId, customerCloudAccountId, req);
    // Tenant-scoped lookup: a foreign tenant's plan is "not found".
    const plan = planId ? await this.servicePlansRepository.findByIdOrThrow(planId) : null;
    // With a plan: the prices its orders use (stored prices when the plan is recalculated daily).
    const listed = plan
      ? await this.planPrices.serverTypesForPlan(plan, providerId, chosenRegion, providerDefaults)
      : await (chosenRegion
          ? this.providerServerTypesService.getServerTypes(providerId, providerDefaults, { region: chosenRegion })
          : this.providerServerTypesService.getServerTypes(providerId, providerDefaults));
    const internal = canViewInternalPricing(req);
    // Own prices for customer cloud accounts are the same for every server type: no price per type.
    const pricedPlan =
      plan &&
      !(
        customerCloudAccountId &&
        ignoresInfrastructureBase(
          planPricingViewFor(
            plan,
            previewPriceVariant(plan, { [CUSTOMER_CLOUD_ACCOUNT_CONFIG_KEY]: customerCloudAccountId }),
          ),
        )
      )
        ? plan
        : null;
    // Without an allow-list nothing else keeps types out that cannot be ordered because they have no price.
    const types =
      pricedPlan && allowsAnyServerType(pricedPlan)
        ? listed.filter((type) => type.priceUnavailable || isUsablePrice(type.priceMonthly))
        : listed;
    // Customers get `customerPrice` in their billing currency (derived from the EUR price; EUR unchanged).
    const customerCurrency = internal ? null : await this.customerCatalogPricing.currencyForRequest(req);
    const converted =
      customerCurrency && customerCurrency !== DEFAULT_CURRENCY && pricedPlan
        ? await Promise.all(
            types.map((type) =>
              type.priceMonthly != null && Number.isFinite(type.priceMonthly)
                ? this.customerCatalogPricing.deriveAmount(
                    this.pricingService.calculate(pricedPlan, type.priceMonthly).totalPrice,
                    customerCurrency,
                  )
                : Promise.resolve(undefined),
            ),
          )
        : null;

    return types.map((type, index) => {
      const eurCustomerPrice =
        pricedPlan && type.priceMonthly != null && Number.isFinite(type.priceMonthly)
          ? this.pricingService.calculate(pricedPlan, type.priceMonthly).totalPrice
          : undefined;

      if (converted && customerCurrency) {
        const customerPrice = converted[index];
        const {
          priceMonthly: _priceMonthly,
          priceHourly: _priceHourly,
          providerCurrency: _providerCurrency,
          providerPriceMonthly: _providerPriceMonthly,
          providerPriceHourly: _providerPriceHourly,
          ...rest
        } = type;

        // For customers `currency` is the currency of `customerPrice` (provider prices are internal).
        return {
          ...rest,
          currency: customerCurrency,
          ...(customerPrice !== undefined && customerPrice !== null ? { customerPrice } : {}),
          ...(customerPrice === null ? { priceUnavailable: true } : {}),
        };
      }

      const customerPrice = eurCustomerPrice;
      // Provider prices are purchase prices (internal): customers only get the final plan price. Prices are EUR
      // (converted from the catalog currency); without an exchange rate they are missing and `priceUnavailable` is set.
      const { priceMonthly, priceHourly, providerCurrency, providerPriceMonthly, providerPriceHourly, ...rest } = type;

      return {
        ...(internal
          ? { ...rest, priceMonthly, priceHourly, providerCurrency, providerPriceMonthly, providerPriceHourly }
          : rest),
        ...(customerPrice !== undefined ? { customerPrice } : {}),
      };
    });
  }

  /**
   * Get geography options (locations/regions) with human-readable labels for a provider.
   * Used by the billing console for location/region enum dropdowns.
   */
  @RequireScopes('catalog:read')
  @Get('providers/:providerId/locations')
  async getProviderLocations(
    @Param('providerId') providerId: string,
    @Query('serviceTypeId', new ParseUUIDPipe({ version: '4', optional: true })) serviceTypeId?: string,
    @Req() req?: RequestWithUser,
    @Query('customerCloudAccountId', new ParseUUIDPipe({ version: '4', optional: true }))
    customerCloudAccountId?: string,
  ): Promise<ProviderLocationDto[]> {
    const providerDefaults = await this.catalogDefaults(providerId, serviceTypeId, customerCloudAccountId, req);

    return this.providerLocationsService.getLocations(providerId, providerDefaults);
  }

  /**
   * Get the OS images a provider offers (provider-neutral canonical ids with the provider image reference).
   * Empty for providers without OS image support. Used for plan defaults, allow-lists and the order wizard.
   * `serverType` keeps only images available for that server type's architecture (fixed plan server types).
   */
  @RequireScopes('catalog:read')
  @Get('providers/:providerId/os-images')
  async getProviderOsImages(
    @Param('providerId') providerId: string,
    @Query('serviceTypeId', new ParseUUIDPipe({ version: '4', optional: true })) serviceTypeId?: string,
    @Query('serverType') serverType?: string,
    @Query('region') region?: string,
    @Req() req?: RequestWithUser,
    @Query('customerCloudAccountId', new ParseUUIDPipe({ version: '4', optional: true }))
    customerCloudAccountId?: string,
  ): Promise<OsImageDto[]> {
    const chosenRegion = parseRegion(providerId, region);
    const serverTypeFilter = serverType?.trim();

    if (serverTypeFilter && !/^[a-z0-9][a-z0-9._-]{0,63}$/i.test(serverTypeFilter)) {
      throw new BadRequestException('serverType is invalid');
    }

    if (!this.osImageSelection) {
      return [];
    }

    const providerDefaults = await this.catalogDefaults(providerId, serviceTypeId, customerCloudAccountId, req);

    return this.osImageSelection.getCatalog(providerId, providerDefaults, {
      serverType: serverTypeFilter || null,
      region: chosenRegion,
    });
  }

  /**
   * Get all registered provider details (id, displayName, configSchema, compatibilityGroup).
   * Used by clients to build provider selectors and validate provider-specific config.
   */
  @RequireScopes('catalog:read')
  @Get('providers')
  async getProviders(@Req() req?: RequestWithUser): Promise<ProviderDetailDto[]> {
    const registered = this.providerRegistry.getProviders();
    // Administrators see which providers still lack platform credentials (service types may bring their own).
    const providers = canViewInternalPricing(req)
      ? registered.map((provider) => ({
          ...provider,
          credentialsConfigured: hasCompleteProviderCredentials(provider.id),
        }))
      : registered;
    const stacks = this.integratedStackRegistry;

    // The `service` enum lists the registered stacks (first-party and DYNAMIC_INTEGRATED_STACK_MODULES) live.
    return stacks ? providers.map((provider) => withProvisioningServiceEnum(provider, stacks)) : providers;
  }

  @RequireScopes('catalog:read')
  @Get()
  async list(
    @Query('limit', new ParseIntPipe({ optional: true })) limit?: number,
    @Query('offset', new ParseIntPipe({ optional: true })) offset?: number,
    @Query('search') search?: string,
  ): Promise<ServiceTypeResponseDto[]> {
    const rows = await this.serviceTypesRepository.findAll(limit ?? 10, offset ?? 0, search);

    return rows.map((row) => this.mapToResponse(row));
  }

  @RequireScopes('catalog:read')
  @Get(':id')
  async get(@Param('id', new ParseUUIDPipe({ version: '4' })) id: string): Promise<ServiceTypeResponseDto> {
    const row = await this.serviceTypesRepository.findByIdOrThrow(id);

    return this.mapToResponse(row);
  }

  @RequireScopes('catalog:admin')
  @Post()
  @UsersRoles(UserRole.ADMIN, UserRole.MANAGER)
  async create(@Body() dto: CreateServiceTypeDto): Promise<ServiceTypeResponseDto> {
    const { provider, allowedProviders, configSchema } = this.resolveProvidersForPersist(dto);
    const providerDefaults = this.resolveProviderDefaultsForPersist(allowedProviders, dto.providerDefaults, undefined);
    const row = await this.serviceTypesRepository.create({
      key: dto.key,
      name: dto.name,
      description: dto.description,
      provider,
      allowedProviders,
      configSchema,
      isActive: dto.isActive ?? true,
      disallowStatutoryWithdrawal: dto.disallowStatutoryWithdrawal ?? false,
      providerDefaults,
    });

    await this.meterService.syncServiceTypeProviderMeters(row);
    this.notificationPublisher.publishServiceTypeAllowedProvidersChanged({
      serviceTypeId: row.id,
      serviceTypeKey: row.key,
      tenantId: row.tenantId ?? getTenantIdOrDefault(),
      previousPrimary: null,
      previousAllowedProviders: [],
      nextPrimary: provider,
      nextAllowedProviders: allowedProviders,
    });
    this.notificationPublisher.publishServiceType('service_type.created', row);

    return this.mapToResponse(row);
  }

  @RequireScopes('catalog:read')
  @Get(':id/meters')
  async listMeters(@Param('id', new ParseUUIDPipe({ version: '4' })) id: string): Promise<AttachedMeterResponseDto[]> {
    const row = await this.serviceTypesRepository.findByIdOrThrow(id);

    await this.meterService.syncServiceTypeProviderMeters(row);

    return await this.meterService.listServiceTypeMeters(id);
  }

  @RequireScopes('catalog:admin')
  @Post(':id/meters')
  @UsersRoles(UserRole.ADMIN, UserRole.MANAGER)
  async attachMeter(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() dto: AttachMeterDto,
  ): Promise<AttachedMeterResponseDto> {
    await this.serviceTypesRepository.findByIdOrThrow(id);

    return await this.meterService.applyCustomerCloudOverride(
      'service_type',
      await this.meterService.attachServiceTypeMeter(id, dto.meterId, dto.unitPriceNet, dto.includedUsage, dto.prices),
      dto,
    );
  }

  @RequireScopes('catalog:admin')
  @Post(':id/meters/:meterId')
  @UsersRoles(UserRole.ADMIN, UserRole.MANAGER)
  async updateMeterAttachment(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Param('meterId', new ParseUUIDPipe({ version: '4' })) meterId: string,
    @Body() dto: UpdateAttachedMeterDto,
  ): Promise<AttachedMeterResponseDto> {
    await this.serviceTypesRepository.findByIdOrThrow(id);

    return await this.meterService.applyCustomerCloudOverride(
      'service_type',
      await this.meterService.updateServiceTypeMeter(id, meterId, dto.unitPriceNet, dto.includedUsage, dto.prices),
      dto,
    );
  }

  @RequireScopes('catalog:admin')
  @Delete(':id/meters/:meterId')
  @UsersRoles(UserRole.ADMIN, UserRole.MANAGER)
  @HttpCode(HttpStatus.NO_CONTENT)
  async detachMeter(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Param('meterId', new ParseUUIDPipe({ version: '4' })) meterId: string,
  ): Promise<void> {
    await this.serviceTypesRepository.findByIdOrThrow(id);
    await this.meterService.detachServiceTypeMeter(id, meterId);
  }

  @RequireScopes('catalog:admin')
  @Post(':id')
  @UsersRoles(UserRole.ADMIN, UserRole.MANAGER)
  async update(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() dto: UpdateServiceTypeDto,
  ): Promise<ServiceTypeResponseDto> {
    const existing = await this.serviceTypesRepository.findByIdOrThrow(id);
    const previousAllowed = resolveServiceTypeAllowedProviders(existing);
    const previousPrimary = existing.provider?.trim() || previousAllowed[0] || null;
    const providersTouched = dto.allowedProviders !== undefined || dto.provider !== undefined;
    const resolved = providersTouched
      ? this.resolveProvidersForPersist({
          provider: dto.provider !== undefined ? dto.provider : existing.provider,
          allowedProviders: dto.allowedProviders !== undefined ? dto.allowedProviders : previousAllowed,
          configSchema: dto.configSchema,
        })
      : {
          provider: existing.provider,
          allowedProviders: previousAllowed,
          configSchema: dto.configSchema ?? existing.configSchema ?? {},
        };
    const providersChanged =
      previousPrimary !== resolved.provider || !allowedProvidersEqual(previousAllowed, resolved.allowedProviders);
    const providerDefaults = this.resolveProviderDefaultsForPersist(
      resolved.allowedProviders,
      dto.providerDefaults,
      normalizeStoredProviderDefaults(existing.providerDefaults),
      providersChanged,
    );
    const row = await this.serviceTypesRepository.update(id, {
      name: dto.name,
      description: dto.description,
      ...(providersTouched
        ? {
            provider: resolved.provider,
            allowedProviders: resolved.allowedProviders,
            configSchema: resolved.configSchema,
          }
        : dto.configSchema !== undefined
          ? { configSchema: dto.configSchema }
          : {}),
      isActive: dto.isActive,
      disallowStatutoryWithdrawal: dto.disallowStatutoryWithdrawal,
      ...(providerDefaults !== undefined ? { providerDefaults } : {}),
    });

    await this.meterService.syncServiceTypeProviderMeters(row);

    if (providersChanged) {
      this.notificationPublisher.publishServiceTypeAllowedProvidersChanged({
        serviceTypeId: row.id,
        serviceTypeKey: row.key,
        tenantId: row.tenantId ?? getTenantIdOrDefault(),
        previousPrimary,
        previousAllowedProviders: previousAllowed,
        nextPrimary: resolved.provider,
        nextAllowedProviders: resolved.allowedProviders,
      });
    }

    this.notificationPublisher.publishServiceType('service_type.updated', row);

    return this.mapToResponse(row);
  }

  @RequireScopes('catalog:admin')
  @Delete(':id')
  @UsersRoles(UserRole.ADMIN, UserRole.MANAGER)
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@Param('id', new ParseUUIDPipe({ version: '4' })) id: string) {
    const meterLinks = await this.meterService.listServiceTypeMeters(id);

    try {
      await this.serviceTypesRepository.delete(id);
    } catch (error: unknown) {
      // Plans (also inactive ones), subscription items and backorders keep their service type.
      if (isPostgresForeignKeyViolation(error)) {
        throw new BadRequestException(
          'Service type is still referenced by service plans or subscriptions and cannot be deleted; deactivate it instead',
        );
      }

      throw error;
    }

    // Currency prices of the meter overrides have no foreign key.
    await this.meterService.deleteOverridePrices(CatalogPriceTargetType.SERVICE_TYPE_METER, meterLinks ?? []);
    this.notificationPublisher.publishServiceType('service_type.deleted', { id });
  }

  private resolveProvidersForPersist(dto: {
    provider?: string | null;
    allowedProviders?: string[];
    configSchema?: Record<string, unknown>;
  }): { provider: string | null; allowedProviders: string[]; configSchema: Record<string, unknown> } {
    let allowedProviders = normalizeAllowedProviders(dto.allowedProviders);

    if (allowedProviders.length === 0) {
      const legacy = typeof dto.provider === 'string' ? dto.provider.trim() : '';

      if (legacy) {
        allowedProviders = [legacy];
      }
    }

    // Non-empty allowlist wins over a null/empty provider field (primary is derived from the list).
    // None is represented only by an empty allowlist (and null primary).

    const compatibilityError = assertProvidersCompatible(allowedProviders, (id) =>
      this.providerRegistry.getProvider(id),
    );

    if (compatibilityError) {
      throw new BadRequestException(compatibilityError);
    }

    const provider = resolvePrimaryProvider(allowedProviders);
    let configSchema = dto.configSchema ?? {};

    if (provider) {
      const registered = this.providerRegistry.getProvider(provider)?.configSchema;

      if (registered && (!dto.configSchema || Object.keys(dto.configSchema).length === 0)) {
        configSchema = { ...registered };
      }
    } else {
      configSchema = dto.configSchema ?? {};
    }

    return { provider, allowedProviders, configSchema };
  }

  private resolveProviderDefaultsForPersist(
    allowedProviders: string[],
    input: Record<string, string> | undefined,
    existing: Record<string, string> | undefined,
    providersChanged = false,
  ): Record<string, string> | undefined {
    const allowedKeys = getProvidersEnvDefaultFieldKeys(allowedProviders);

    if (input !== undefined) {
      return sanitizeProviderDefaults(input, allowedKeys);
    }

    if (providersChanged && existing) {
      return sanitizeProviderDefaults(existing, allowedKeys);
    }

    return undefined;
  }

  /**
   * Credentials for reading a provider's catalog: the caller's own cloud account when given (strict, never the
   * platform's), else those of the service type.
   */
  private async catalogDefaults(
    providerId: string,
    serviceTypeId: string | undefined,
    customerCloudAccountId: string | undefined,
    req: RequestWithUser | undefined,
  ): Promise<Record<string, string> | undefined> {
    if (customerCloudAccountId) {
      if (!this.cloudCredentials) {
        throw new BadRequestException('Customer cloud accounts are not available');
      }

      return await this.cloudCredentials.providerDefaultsOfOwnAccount({
        userId: getUserFromRequest(req ?? ({} as RequestWithUser)).userId,
        accountId: customerCloudAccountId,
        providerId,
      });
    }

    if (!serviceTypeId) {
      return undefined;
    }

    const serviceType = await this.serviceTypesRepository.findByIdOrThrow(serviceTypeId);

    return resolveServiceTypeAllowedProviders(serviceType).includes(providerId)
      ? normalizeStoredProviderDefaults(serviceType.providerDefaults)
      : {};
  }

  private mapToResponse(row: ServiceTypeEntity): ServiceTypeResponseDto {
    const allowedProviders = resolveServiceTypeAllowedProviders(row);
    const providerDefaults = normalizeStoredProviderDefaults(row.providerDefaults);
    const { providerDefaultsConfigured } = maskProviderDefaultsForResponse(
      providerDefaults,
      getProvidersEnvDefaultFields(allowedProviders),
    );

    return {
      id: row.id,
      key: row.key,
      name: row.name,
      description: row.description,
      provider: row.provider?.trim() ? row.provider : (allowedProviders[0] ?? null),
      allowedProviders,
      configSchema: row.configSchema ?? {},
      isActive: row.isActive,
      disallowStatutoryWithdrawal: row.disallowStatutoryWithdrawal,
      providerDefaultsConfigured,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }
}

/** Region query parameter; it ends up in provider requests, so only plain region ids pass. */
function parseRegion(providerId: string, value: string | undefined): string | undefined {
  const region = value?.trim();

  if (region && (!/^[a-z0-9][a-z0-9-]{0,62}$/i.test(region) || !isRegionOfProvider(providerId, region))) {
    throw new BadRequestException('region is invalid');
  }

  return region || undefined;
}
