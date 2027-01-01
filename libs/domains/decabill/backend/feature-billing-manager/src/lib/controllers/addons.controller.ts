import { RequireScopes, UserRole, UsersRoles } from '@forepath/identity/backend';
import { DEFAULT_CURRENCY, normalizeCurrency } from '@forepath/shared/shared/util-currency';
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
} from '@nestjs/common';

import { normalizeCustomerCloudPricingMode } from '../cloud-accounts/constants/customer-cloud.constants';
import { CustomerCloudCatalogSettingsService } from '../cloud-accounts/services/customer-cloud-catalog-settings.service';
import { CatalogPriceTargetType } from '../constants/catalog-price.constants';
import { AddonResponseDto } from '../dto/addon-response.dto';
import { CreateAddonDto } from '../dto/create-addon.dto';
import { AttachedMeterResponseDto } from '../dto/meter-response.dto';
import { AttachMeterDto, UpdateAttachedMeterDto } from '../dto/meter.dto';
import { UpdateAddonDto } from '../dto/update-addon.dto';
import { AddonEntity } from '../entities/addon.entity';
import { BillingIntervalType } from '../entities/service-plan.entity';
import { BillingNotificationPublisher } from '../notifications/billing-notification.publisher';
import { AddonsRepository } from '../repositories/addons.repository';
import { AddonChildrenService } from '../services/addon-children.service';
import { AddonService } from '../services/addon.service';
import { CatalogPriceViewsService, type CatalogPriceViews } from '../services/catalog-price-views.service';
import { CatalogPricesService } from '../services/catalog-prices.service';
import { MeterService } from '../services/meter.service';
import { PlanBaseCurrencyService } from '../services/plan-base-currency.service';
import { PlanOsImageValidationService } from '../services/plan-os-image-validation.service';
import { StartRatesAdminService } from '../services/start-rates-admin.service';
import { interpolateAddonScriptTemplate, parseAddonConfigFields } from '../utils/addon-config.utils';
import { normalizeOsImagePatterns, sameOsImagePatterns, validateOsImagePatterns } from '../utils/os-image.utils';

@Controller('addons')
@RequireScopes('catalog:admin')
export class AddonsController {
  constructor(
    private readonly addonsRepository: AddonsRepository,
    private readonly addonService: AddonService,
    private readonly meterService: MeterService,
    private readonly catalogPriceViews: CatalogPriceViewsService,
    private readonly baseCurrency: PlanBaseCurrencyService,
    private readonly catalogPrices: CatalogPricesService,
    private readonly addonChildren: AddonChildrenService,
    @Optional() private readonly notificationPublisher?: BillingNotificationPublisher,
    @Optional() private readonly planOsImageValidation?: PlanOsImageValidationService,
    @Optional() private readonly customerCloudSettings?: CustomerCloudCatalogSettingsService,
    @Optional() private readonly startRates?: StartRatesAdminService,
  ) {}

  @Get()
  @UsersRoles(UserRole.ADMIN, UserRole.MANAGER)
  async list(
    @Query('limit', new ParseIntPipe({ optional: true })) limit?: number,
    @Query('offset', new ParseIntPipe({ optional: true })) offset?: number,
    @Query('search') search?: string,
  ): Promise<AddonResponseDto[]> {
    const rows = await this.addonsRepository.findAll(limit ?? 10, offset ?? 0, search);
    const views = await this.priceViews(rows);

    return await Promise.all(rows.map((row) => this.mapToResponse(row, false, views.get(row.id))));
  }

  @Get('modules')
  @UsersRoles(UserRole.ADMIN, UserRole.MANAGER)
  @RequireScopes('catalog:admin')
  async listModules(): Promise<
    Array<{
      key: string;
      displayName: string;
      childAddons: Array<{ addonKey: string; mandatory: boolean }>;
      requiredModules: Array<{ moduleKey: string }>;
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
    }>
  > {
    return this.addonService.listRegisteredModules();
  }

  @Get(':id/meters')
  @UsersRoles(UserRole.ADMIN, UserRole.MANAGER)
  @RequireScopes('catalog:admin')
  async listMeters(@Param('id', new ParseUUIDPipe({ version: '4' })) id: string): Promise<AttachedMeterResponseDto[]> {
    await this.addonsRepository.findByIdOrThrow(id);

    return await this.meterService.listAddonMeters(id);
  }

  @Post(':id/meters')
  @UsersRoles(UserRole.ADMIN, UserRole.MANAGER)
  async attachMeter(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() dto: AttachMeterDto,
  ): Promise<AttachedMeterResponseDto> {
    await this.addonsRepository.findByIdOrThrow(id);

    return await this.meterService.applyCustomerCloudOverride(
      'addon',
      await this.meterService.attachAddonMeter(id, dto.meterId, dto.unitPriceNet, dto.includedUsage, dto.prices),
      dto,
    );
  }

  @Post(':id/meters/:meterId')
  @UsersRoles(UserRole.ADMIN, UserRole.MANAGER)
  async updateMeterAttachment(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Param('meterId', new ParseUUIDPipe({ version: '4' })) meterId: string,
    @Body() dto: UpdateAttachedMeterDto,
  ): Promise<AttachedMeterResponseDto> {
    await this.addonsRepository.findByIdOrThrow(id);

    return await this.meterService.applyCustomerCloudOverride(
      'addon',
      await this.meterService.updateAddonMeter(id, meterId, dto.unitPriceNet, dto.includedUsage, dto.prices),
      dto,
    );
  }

  @Delete(':id/meters/:meterId')
  @UsersRoles(UserRole.ADMIN, UserRole.MANAGER)
  @HttpCode(HttpStatus.NO_CONTENT)
  async detachMeter(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Param('meterId', new ParseUUIDPipe({ version: '4' })) meterId: string,
  ): Promise<void> {
    await this.addonsRepository.findByIdOrThrow(id);
    await this.meterService.detachAddonMeter(id, meterId);
  }

  @Get(':id')
  @UsersRoles(UserRole.ADMIN, UserRole.MANAGER)
  async get(@Param('id', new ParseUUIDPipe({ version: '4' })) id: string): Promise<AddonResponseDto> {
    const row = await this.addonsRepository.findByIdOrThrow(id);

    return await this.mapToResponse(row, true);
  }

  @Post()
  @UsersRoles(UserRole.ADMIN, UserRole.MANAGER)
  async create(@Body() dto: CreateAddonDto): Promise<AddonResponseDto> {
    this.addonService.validateCreatePayload(dto);
    this.catalogPriceViews.validateInput(CatalogPriceTargetType.ADDON, dto.prices, dto.baseCurrency);

    const priceColumns = await this.baseCurrency.resolveAddon(dto);
    const customerCloudColumns =
      (await this.customerCloudSettings?.resolveAddonColumns({ dto, baseCurrency: priceColumns.baseCurrency })) ?? {};
    const startRateColumns =
      (await this.startRates?.resolveColumns({
        owner: 'addon',
        dto: dto.startRates ?? {},
        baseCurrency: priceColumns.baseCurrency,
      })) ?? {};
    const sanitized = this.addonService.resolveConfigForWrite({
      implementationType: dto.implementationType,
      moduleKey: dto.moduleKey,
      configSchema: dto.configSchema,
      defaultValues: dto.defaultValues,
    });
    const envKeys = sanitized.configSchema.environmentVariables.map((field) => field.key);

    this.assertScriptTemplateInterpolable(dto.implementationType, dto.scriptTemplate, envKeys);
    this.assertScriptTemplateInterpolable(dto.implementationType, dto.deprovisionScriptTemplate, envKeys);
    this.assertScriptTemplateInterpolable(dto.implementationType, dto.metricsScriptTemplate, envKeys);

    // A new addon is not referenced by anything yet, so no cycle can go through it.
    const childLists = await this.addonChildren.validateChildAddonLists(
      null,
      dto.childAddonIds ?? [],
      dto.mandatoryChildAddonIds ?? [],
    );
    const row = await this.addonsRepository.create({
      key: dto.key.trim(),
      name: dto.name.trim(),
      description: dto.description?.trim() || undefined,
      implementationType: dto.implementationType,
      moduleKey: dto.implementationType === 'module' ? dto.moduleKey?.trim() || null : null,
      scriptTemplate: dto.implementationType === 'script' ? dto.scriptTemplate?.trim() || null : null,
      deprovisionScriptTemplate:
        dto.implementationType === 'script' ? dto.deprovisionScriptTemplate?.trim() || null : null,
      metricsScriptTemplate: dto.implementationType === 'script' ? dto.metricsScriptTemplate?.trim() || null : null,
      configSchema: { ...sanitized.configSchema } as Record<string, unknown>,
      configDefaultValues:
        Object.keys(sanitized.configDefaultValues).length > 0 ? sanitized.configDefaultValues : undefined,
      compatibleProviders: (dto.compatibleProviders ?? []).map((p) => p.trim()).filter(Boolean),
      compatibleOsImages: this.normalizeCompatibleOsImagesInput(dto.compatibleOsImages),
      basePrice: priceColumns.basePrice ?? null,
      baseCurrency: priceColumns.baseCurrency,
      baseCurrencyBasePrice: priceColumns.baseCurrencyBasePrice,
      priceIntervalType: (dto.priceIntervalType as BillingIntervalType) ?? null,
      priceIntervalValue: dto.priceIntervalValue ?? null,
      childAddonIds: childLists.childAddonIds,
      mandatoryChildAddonIds: childLists.mandatoryChildAddonIds,
      isActive: dto.isActive ?? true,
      ...customerCloudColumns,
      ...startRateColumns,
    });

    await this.meterService.syncAddonModuleMeters(row);
    await this.catalogPriceViews.save(CatalogPriceTargetType.ADDON, row.id, dto.prices, row.baseCurrency);
    await this.baseCurrency.syncAddonManagedPrice(row);
    await this.customerCloudSettings?.syncAddonPrices(row, dto.customerCloudPrices);
    await this.startRates?.syncPrices('addon', row, dto.startRates ?? {});
    this.notificationPublisher?.publishCatalogAddon('addon.created', row);

    return await this.mapToResponse(row, true);
  }

  @Post(':id')
  @UsersRoles(UserRole.ADMIN, UserRole.MANAGER)
  async update(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() dto: UpdateAddonDto,
  ): Promise<AddonResponseDto> {
    const existing = await this.addonsRepository.findByIdOrThrow(id);

    this.addonService.assertIntegratedAddonUpdate(existing, dto);
    const validated = this.addonService.validateUpdatePayload(existing, dto);
    const baseCurrency = normalizeCurrency(dto.baseCurrency ?? existing.baseCurrency);

    this.catalogPriceViews.validateInput(CatalogPriceTargetType.ADDON, dto.prices, baseCurrency);
    const updatePayload: Partial<AddonEntity> = {};

    if (dto.name !== undefined) {
      updatePayload.name = dto.name.trim();
    }

    if (dto.description !== undefined) {
      // null clears the column (TypeORM's save() skips undefined properties).
      updatePayload.description = dto.description.trim() || null;
    }

    updatePayload.implementationType = validated.implementationType;
    updatePayload.moduleKey = validated.implementationType === 'module' ? validated.moduleKey?.trim() || null : null;
    updatePayload.scriptTemplate =
      validated.implementationType === 'script' ? validated.scriptTemplate?.trim() || null : null;

    const mergedDeprovisionScriptTemplate =
      dto.deprovisionScriptTemplate !== undefined ? dto.deprovisionScriptTemplate : existing.deprovisionScriptTemplate;

    updatePayload.deprovisionScriptTemplate =
      validated.implementationType === 'script' ? mergedDeprovisionScriptTemplate?.trim() || null : null;

    const mergedMetricsScriptTemplate =
      dto.metricsScriptTemplate !== undefined ? dto.metricsScriptTemplate : existing.metricsScriptTemplate;

    updatePayload.metricsScriptTemplate =
      validated.implementationType === 'script' ? mergedMetricsScriptTemplate?.trim() || null : null;

    if (
      dto.configSchema !== undefined ||
      dto.defaultValues !== undefined ||
      dto.implementationType !== undefined ||
      dto.moduleKey !== undefined
    ) {
      const sanitized = this.addonService.resolveConfigForWrite({
        implementationType: validated.implementationType,
        moduleKey: validated.moduleKey,
        configSchema: dto.configSchema,
        defaultValues: dto.defaultValues,
        existing,
      });

      updatePayload.configSchema = { ...sanitized.configSchema } as Record<string, unknown>;
      updatePayload.configDefaultValues =
        Object.keys(sanitized.configDefaultValues).length > 0 ? sanitized.configDefaultValues : undefined;
    }

    const scriptTemplate =
      updatePayload.scriptTemplate !== undefined ? updatePayload.scriptTemplate : existing.scriptTemplate;
    const schemaForScript =
      (updatePayload.configSchema as Record<string, unknown> | undefined) ?? existing.configSchema;
    const envKeys = parseAddonConfigFields(schemaForScript).map((field) => field.key);

    this.assertScriptTemplateInterpolable(validated.implementationType, scriptTemplate ?? undefined, envKeys);
    this.assertScriptTemplateInterpolable(
      validated.implementationType,
      updatePayload.deprovisionScriptTemplate ?? undefined,
      envKeys,
    );
    this.assertScriptTemplateInterpolable(
      validated.implementationType,
      updatePayload.metricsScriptTemplate ?? undefined,
      envKeys,
    );

    if (dto.compatibleOsImages !== undefined) {
      const compatibleOsImages = this.normalizeCompatibleOsImagesInput(dto.compatibleOsImages);

      if (!sameOsImagePatterns(compatibleOsImages, existing.compatibleOsImages ?? [])) {
        // Narrowing an addon's compatibility must not leave an active plan without a usable OS image.
        await this.planOsImageValidation?.assertActivePlansStillValid(() => true, {
          addons: new Map([[existing.id, compatibleOsImages]]),
        });
      }

      updatePayload.compatibleOsImages = compatibleOsImages;
    }

    if (dto.compatibleProviders !== undefined) {
      updatePayload.compatibleProviders = dto.compatibleProviders.map((p) => p.trim()).filter(Boolean);
    }

    if (dto.basePrice !== undefined || dto.baseCurrency !== undefined) {
      const keepsBase = baseCurrency === normalizeCurrency(existing.baseCurrency) && baseCurrency !== DEFAULT_CURRENCY;
      const resolved = await this.baseCurrency.resolveAddon({
        baseCurrency,
        basePrice:
          dto.basePrice !== undefined
            ? dto.basePrice
            : keepsBase
              ? (existing.baseCurrencyBasePrice ?? null)
              : (existing.basePrice ?? null),
      });

      updatePayload.basePrice = resolved.basePrice ?? null;
      updatePayload.baseCurrency = resolved.baseCurrency;
      updatePayload.baseCurrencyBasePrice = resolved.baseCurrencyBasePrice;
    }

    if (dto.priceIntervalType !== undefined) {
      updatePayload.priceIntervalType = (dto.priceIntervalType as BillingIntervalType) ?? null;
    }

    if (dto.priceIntervalValue !== undefined) {
      updatePayload.priceIntervalValue = dto.priceIntervalValue;
    }

    if (dto.isActive !== undefined) {
      if (dto.isActive === false && existing.isActive) {
        await this.addonService.assertNotReferencedByActivePlans(id);
        await this.addonChildren.assertNotReferencedAsChild(id);
      }

      updatePayload.isActive = dto.isActive;
    }

    if (dto.childAddonIds !== undefined || dto.mandatoryChildAddonIds !== undefined) {
      const childAddonIds = dto.childAddonIds ?? existing.childAddonIds ?? [];
      // An explicit mandatory list must be a subset (validated); stored entries are pruned to the new children.
      const mandatoryChildAddonIds =
        dto.mandatoryChildAddonIds ??
        (existing.mandatoryChildAddonIds ?? []).filter((childId) => childAddonIds.includes(childId));
      const childLists = await this.addonChildren.validateChildAddonLists(id, childAddonIds, mandatoryChildAddonIds);

      updatePayload.childAddonIds = childLists.childAddonIds;
      updatePayload.mandatoryChildAddonIds = childLists.mandatoryChildAddonIds;
    }

    Object.assign(
      updatePayload,
      (await this.customerCloudSettings?.resolveAddonColumns({
        dto,
        existing,
        baseCurrency: updatePayload.baseCurrency ?? existing.baseCurrency,
      })) ?? {},
    );

    Object.assign(
      updatePayload,
      (await this.startRates?.resolveColumns({
        owner: 'addon',
        dto: dto.startRates ?? {},
        existing,
        baseCurrency: updatePayload.baseCurrency ?? existing.baseCurrency,
      })) ?? {},
    );

    const row = await this.addonsRepository.update(id, updatePayload);

    await this.meterService.syncAddonModuleMeters(row);
    await this.catalogPriceViews.save(CatalogPriceTargetType.ADDON, row.id, dto.prices, row.baseCurrency);

    if (
      normalizeCurrency(existing.baseCurrency) !== DEFAULT_CURRENCY &&
      normalizeCurrency(existing.baseCurrency) !== normalizeCurrency(row.baseCurrency) &&
      // An explicit price the admin submitted for the former base currency in this save stays.
      !(dto.prices ?? []).some(
        (price) => normalizeCurrency(price.currency) === normalizeCurrency(existing.baseCurrency),
      )
    ) {
      await this.catalogPrices.delete(CatalogPriceTargetType.ADDON, id, existing.baseCurrency).catch(() => undefined);
    }

    await this.baseCurrency.syncAddonManagedPrice(row);
    await this.customerCloudSettings?.syncAddonPrices(row, dto.customerCloudPrices);
    await this.startRates?.syncPrices('addon', row, dto.startRates ?? {}, existing.baseCurrency);
    this.notificationPublisher?.publishCatalogAddon('addon.updated', row);

    return await this.mapToResponse(row, true);
  }

  @Delete(':id')
  @UsersRoles(UserRole.ADMIN, UserRole.MANAGER)
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@Param('id', new ParseUUIDPipe({ version: '4' })) id: string): Promise<void> {
    await this.addonService.assertCanDelete(id);
    await this.addonChildren.assertNotReferencedAsChild(id);

    const meterLinks = await this.meterService.listAddonMeters(id);

    await this.addonsRepository.delete(id);
    await this.catalogPriceViews.deleteForTargets(CatalogPriceTargetType.ADDON, [id]);
    await this.startRates?.deletePrices('addon', id);
    await this.catalogPriceViews.deleteForTargets(
      CatalogPriceTargetType.ADDON_METER,
      meterLinks.map((link) => link.attachmentId),
    );
    this.notificationPublisher?.publishCatalogAddon('addon.deleted', { id });
  }

  private assertScriptTemplateInterpolable(
    implementationType: string,
    scriptTemplate: string | null | undefined,
    envKeys: string[],
  ): void {
    if (implementationType !== 'script' || !scriptTemplate?.trim()) {
      return;
    }

    const sampleEnv = Object.fromEntries(envKeys.map((key) => [key, 'sample-value']));

    try {
      interpolateAddonScriptTemplate(scriptTemplate.trim(), sampleEnv, envKeys);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Invalid addon script template';

      throw new BadRequestException(message);
    }
  }

  /** Explicit currency prices and effective price per relevant currency of the addon base prices. */
  private async priceViews(rows: AddonEntity[]): Promise<Map<string, CatalogPriceViews>> {
    return await this.catalogPriceViews.forTargets(
      CatalogPriceTargetType.ADDON,
      rows.map((row) => ({
        targetId: row.id,
        eurAmount:
          row.basePrice !== null && row.basePrice !== undefined && row.basePrice !== '' ? Number(row.basePrice) : null,
      })),
    );
  }

  private async mapToResponse(
    row: AddonEntity,
    includeDefaults: boolean,
    views?: CatalogPriceViews,
  ): Promise<AddonResponseDto> {
    const priceViews = views ?? (await this.priceViews([row])).get(row.id);

    return {
      id: row.id,
      key: row.key,
      name: row.name,
      description: row.description ?? null,
      implementationType: row.implementationType,
      moduleKey: row.moduleKey ?? null,
      scriptTemplate: row.scriptTemplate ?? null,
      deprovisionScriptTemplate: row.deprovisionScriptTemplate ?? null,
      metricsScriptTemplate: row.metricsScriptTemplate ?? null,
      configSchema: row.configSchema ?? {},
      ...(includeDefaults && row.configDefaultValues ? { defaultValues: { ...row.configDefaultValues } } : {}),
      compatibleProviders: row.compatibleProviders ?? [],
      compatibleOsImages: row.compatibleOsImages ?? [],
      basePrice: row.basePrice ?? null,
      baseCurrency: normalizeCurrency(row.baseCurrency),
      baseCurrencyBasePrice: row.baseCurrencyBasePrice ?? null,
      priceIntervalType: row.priceIntervalType ?? null,
      priceIntervalValue: row.priceIntervalValue ?? null,
      meters: await this.meterService.listAddonMeters(row.id),
      childAddonIds: row.childAddonIds ?? [],
      mandatoryChildAddonIds: row.mandatoryChildAddonIds ?? [],
      declaredChildAddons: await this.addonChildren.declaredChildLinksForAddon(row),
      isActive: row.isActive,
      integrated: row.isIntegrated === true,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      prices: priceViews?.prices ?? [],
      currencyPrices: priceViews?.currencyPrices ?? [],
      customerCloudPricingMode: normalizeCustomerCloudPricingMode(row.customerCloudPricingMode),
      customerCloudBasePrice: row.customerCloudBasePrice ?? null,
      customerCloudBaseCurrencyBasePrice: row.customerCloudBaseCurrencyBasePrice ?? null,
      customerCloudPrices: (await this.customerCloudSettings?.addonPrices(row.id)) ?? [],
      startRates: await this.startRates?.response('addon', row),
    };
  }

  private normalizeCompatibleOsImagesInput(values: string[] | undefined): string[] {
    const error = validateOsImagePatterns(values);

    if (error) {
      throw new BadRequestException(error);
    }

    return normalizeOsImagePatterns(values);
  }
}
