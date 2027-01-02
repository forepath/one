import { isDeepStrictEqual } from 'node:util';

import { TENANTS, type TenantsApi } from '@decabill/platform-api';
import {
  type BillingAddonModule,
  type IntegratedCatalogAddonDefinition,
  normalizeOsImagePatterns,
} from '@forepath/decabill/backend/util-contributor-host';
import { runWithTenantId } from '@forepath/shared/backend';
import { isUniqueConstraintViolation } from '@forepath/shared/backend/util-database';
import { shouldRunMigrations } from '@forepath/shared/backend/util-queue';
import { Inject, Injectable, Logger, Optional, type OnApplicationBootstrap } from '@nestjs/common';

import type { AddonEntity } from '../entities/addon.entity';
import { BillingIntervalType } from '../entities/service-plan.entity';
import { CatalogEventsService } from '../notifications/catalog/catalog-events.service';
import { AddonsRepository } from '../repositories/addons.repository';

import { AddonModuleRegistryService } from './addon-module-registry.service';
import { AddonService } from './addon.service';
import { MeterService } from './meter.service';

/**
 * Keeps the catalog add-ons of integrated (first-party) add-on modules (`integratedCatalogAddon`) in every tenant:
 * creates a missing one, adopts an existing catalog add-on of the module (oldest, the one with the declared key
 * first), and re-activates it. Runs once on startup in the process that runs migrations (after them).
 */
@Injectable()
export class IntegratedAddonCatalogService implements OnApplicationBootstrap {
  private readonly logger = new Logger(IntegratedAddonCatalogService.name);

  constructor(
    private readonly addonsRepository: AddonsRepository,
    private readonly addonModuleRegistry: AddonModuleRegistryService,
    private readonly addonService: AddonService,
    private readonly meterService: MeterService,
    @Optional() @Inject(TENANTS) private readonly tenants?: TenantsApi,
    @Optional() private readonly notifications?: CatalogEventsService,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    if (!shouldRunMigrations()) {
      return;
    }

    await this.ensureAllTenants();
  }

  async ensureAllTenants(): Promise<void> {
    const configured = this.tenants?.getConfiguredTenants() ?? [];

    for (const tenantId of configured.length > 0 ? configured : ['default']) {
      await runWithTenantId(tenantId, () => this.ensureForTenant()).catch((error: unknown) =>
        this.logger.error(`Integrated add-ons of tenant ${tenantId} not registered: ${(error as Error).message}`),
      );
    }
  }

  /** Ensures the catalog add-on of every integrated module in the current tenant. */
  async ensureForTenant(): Promise<AddonEntity[]> {
    const ensured: AddonEntity[] = [];

    for (const module of this.addonModuleRegistry.list()) {
      if (module.integratedCatalogAddon) {
        ensured.push(await this.ensureModule(module, module.integratedCatalogAddon));
      }
    }

    return ensured;
  }

  /** True when the module key belongs to an integrated module. */
  isIntegratedModule(moduleKey: string | null | undefined): boolean {
    return !!moduleKey && !!this.addonModuleRegistry.get(moduleKey)?.integratedCatalogAddon;
  }

  private async ensureModule(
    module: BillingAddonModule,
    definition: IntegratedCatalogAddonDefinition,
  ): Promise<AddonEntity> {
    const candidates = await this.addonsRepository.findByModuleKey(module.key);
    const adopted =
      candidates.find((addon) => addon.isIntegrated) ??
      candidates.find((addon) => addon.key === definition.key) ??
      candidates[0];

    if (adopted) {
      const configSchema = this.currentConfigSchema(module, adopted);

      if (adopted.isIntegrated && adopted.isActive && !configSchema) {
        return adopted;
      }

      // Adopt (or re-activate): integrated add-ons are always active; the rest of the admin configuration stays.
      const row = await this.addonsRepository.update(adopted.id, {
        isIntegrated: true,
        isActive: true,
        ...(configSchema ? { configSchema } : {}),
      });

      this.notifications?.publishCatalogAddon('addon.updated', row);

      return row;
    }

    return await this.createCatalogAddon(module, definition);
  }

  /** Field definitions of the module when the stored ones are outdated (after an update); defaults stay as they are. */
  private currentConfigSchema(module: BillingAddonModule, stored: AddonEntity): Record<string, unknown> | null {
    if (!module.configFields?.length) {
      return null;
    }

    const { configSchema } = this.addonService.resolveConfigForWrite({
      implementationType: 'module',
      moduleKey: module.key,
      existing: stored,
    });

    // jsonb does not keep the order of keys.
    return isDeepStrictEqual(JSON.parse(JSON.stringify(configSchema)), stored.configSchema)
      ? null
      : ({ ...configSchema } as Record<string, unknown>);
  }

  private async createCatalogAddon(
    module: BillingAddonModule,
    definition: IntegratedCatalogAddonDefinition,
  ): Promise<AddonEntity> {
    // The declared key may be taken by an unrelated add-on: fall back to a suffixed key (keys are unique per tenant).
    const key = (await this.addonsRepository.findByKey(definition.key))
      ? `${definition.key}-integrated`
      : definition.key;
    const config = this.addonService.resolveConfigForWrite({ implementationType: 'module', moduleKey: module.key });

    try {
      const row = await this.addonsRepository.create({
        key,
        name: definition.name,
        description: definition.description,
        implementationType: 'module',
        moduleKey: module.key,
        configSchema: { ...config.configSchema } as Record<string, unknown>,
        configDefaultValues:
          Object.keys(config.configDefaultValues).length > 0 ? config.configDefaultValues : undefined,
        compatibleProviders: [],
        compatibleOsImages: normalizeOsImagePatterns(definition.compatibleOsImages),
        basePrice: '0',
        priceIntervalType: BillingIntervalType.MONTH,
        priceIntervalValue: 1,
        childAddonIds: [],
        mandatoryChildAddonIds: [],
        isActive: true,
        isIntegrated: true,
      });

      await this.meterService.syncAddonModuleMeters(row);
      this.notifications?.publishCatalogAddon('addon.created', row);
      this.logger.log(`Registered integrated add-on "${module.key}" (${row.key})`);

      return row;
    } catch (error) {
      // Another process registered it concurrently.
      if (isUniqueConstraintViolation(error)) {
        const existing = (await this.addonsRepository.findByModuleKey(module.key)).find((addon) => addon.isIntegrated);

        if (existing) {
          return existing;
        }
      }

      throw error;
    }
  }
}
