import { ADDON_SETTINGS_CATEGORY_PREFIX } from '@forepath/decabill/backend/util-contributor-host';
import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { RegistrationSet } from '@forepath/shared/backend/util-contributors';
import {
  SettingDefinition,
  SettingsLevel,
  SettingsOverridesManager,
  SettingsOverviewResponse,
  SettingStateView,
} from '@forepath/shared/backend/util-settings-overrides';
import {
  ForbiddenException,
  Injectable,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
  Optional,
} from '@nestjs/common';

import {
  AccountingBooksCurrencyService,
  BOOKS_CURRENCY_RELEVANT_SETTINGS,
} from '../accounting/services/accounting-books-currency.service';
import {
  ADDON_SETTINGS_CATEGORIES_AFTER,
  BILLING_SETTINGS,
  BILLING_SETTINGS_CATEGORIES,
} from '../constants/billing-settings.catalog';
import { BillingNotificationPublisher } from '../notifications/billing-notification.publisher';
import { BillingSettingsOverridesRepository } from '../repositories/billing-settings-overrides.repository';
import { resolveAdminViewTenant } from '../utils/admin-view-tenant.util';

import { BillingTenantService } from './billing-tenant.service';
import { TenantsGlobalViewsConfigService } from './tenants-global-views-config.service';

interface ResolvedSettingsTarget {
  level: SettingsLevel;
  tenantId: string | undefined;
}

/**
 * Console overrides of billing manager settings: tenant override → override for all tenants → environment.
 *
 * Access: every billing admin manages the tenant settings of the own tenant. Admins of tenants listed in
 * `TENANTS_ALLOW_GLOBAL_VIEWS` additionally manage the overrides for all tenants and the settings of every
 * configured tenant (`viewTenantId`).
 */
@Injectable()
export class BillingSettingsService implements OnModuleInit, OnModuleDestroy {
  private readonly manager: SettingsOverridesManager;
  /** Per-module add-on categories (`addons_<moduleKey>`) with the module display name, in registration order. */
  private readonly addonCategories = new Map<string, string>();

  constructor(
    repository: BillingSettingsOverridesRepository,
    private readonly globalViews: TenantsGlobalViewsConfigService,
    private readonly tenants: BillingTenantService,
    /** Cross-tenant check: tenants sharing the books keep one functional currency. */
    @Optional() private readonly booksCurrency?: AccountingBooksCurrencyService,
    @Optional() private readonly notifications?: BillingNotificationPublisher,
    @Optional() registrations?: RegistrationSet,
  ) {
    const declared = registrations?.settings ?? [];

    this.manager = new SettingsOverridesManager(repository, [...BILLING_SETTINGS, ...declared]);
    this.addAddonCategories(declared);
  }

  async onModuleInit(): Promise<void> {
    await this.manager.start();
  }

  /** Re-reads the overrides now, so a change made in another process is not missed until the next interval. */
  async refresh(): Promise<void> {
    await this.manager.refresh();
  }

  onModuleDestroy(): void {
    this.manager.stop();
  }

  /** Provider-declared settings (Providers and Add-ons categories); returns the keys that were added. */
  async addProviderDefinitions(definitions: readonly SettingDefinition[]): Promise<string[]> {
    this.addAddonCategories(definitions);

    return await this.manager.addDefinitions(definitions);
  }

  private addAddonCategories(definitions: readonly SettingDefinition[]): void {
    for (const { category, group } of definitions) {
      if (category.startsWith(ADDON_SETTINGS_CATEGORY_PREFIX) && !this.addonCategories.has(category)) {
        this.addonCategories.set(category, group ?? category);
      }
    }
  }

  /** Static categories with the per-module add-on categories (sorted by display name) after the provider ones. */
  private categories(): string[] {
    const addons = [...this.addonCategories.entries()]
      .sort(([leftId, left], [rightId, right]) => left.localeCompare(right) || leftId.localeCompare(rightId))
      .map(([id]) => id);
    const categories: string[] = [...BILLING_SETTINGS_CATEGORIES];

    categories.splice(categories.indexOf(ADDON_SETTINGS_CATEGORIES_AFTER) + 1, 0, ...addons);

    return categories;
  }

  async getOverview(level?: SettingsLevel, viewTenantId?: string): Promise<SettingsOverviewResponse> {
    const homeTenantId = getRequiredTenantId();
    const canManageGlobal = this.globalViews.isGlobalViewsAllowedForTenant(homeTenantId);
    const target = this.resolveTarget(level ?? (canManageGlobal && !viewTenantId ? 'global' : 'tenant'), viewTenantId);

    return {
      level: target.level,
      tenantId: target.tenantId ?? null,
      homeTenantId,
      canManageGlobal,
      viewableTenants: canManageGlobal ? [...this.tenants.getConfiguredTenants()] : [homeTenantId],
      categories: this.categories(),
      settings: await this.manager.list(target.level, target.tenantId, { revealInherited: canManageGlobal }),
    };
  }

  async upsert(
    settingKey: string,
    value: unknown,
    level: SettingsLevel | undefined,
    viewTenantId: string | undefined,
    updatedByUserId?: string | null,
  ): Promise<SettingStateView> {
    const target = this.resolveTarget(level ?? 'tenant', viewTenantId);

    // Every setting that decides who shares the books (accounting on, issuer prerequisites) or their currency.
    if (BOOKS_CURRENCY_RELEVANT_SETTINGS.has(settingKey) && value !== null && value !== undefined) {
      this.booksCurrency?.assertSettingChange({
        key: settingKey,
        level: target.level,
        tenantId: target.tenantId,
        value: String(value),
      });
    }

    const view = await this.manager.upsert(target.level, settingKey, value, target.tenantId, updatedByUserId, {
      revealInherited: this.canManageGlobal(),
    });

    this.publishSettingChange('setting.updated', view, target);

    return view;
  }

  async reset(settingKey: string, level: SettingsLevel | undefined, viewTenantId: string | undefined) {
    const target = this.resolveTarget(level ?? 'tenant', viewTenantId);

    if (BOOKS_CURRENCY_RELEVANT_SETTINGS.has(settingKey)) {
      this.booksCurrency?.assertSettingChange({
        key: settingKey,
        level: target.level,
        tenantId: target.tenantId,
        value: null,
      });
    }

    const view = await this.manager.reset(target.level, settingKey, target.tenantId, {
      revealInherited: this.canManageGlobal(),
    });

    this.publishSettingChange('setting.deleted', view, target);

    return view;
  }

  /** Webhook of an override change: key, level, tenant and whether the setting is secret; never the value. */
  private publishSettingChange(
    type: 'setting.updated' | 'setting.deleted',
    view: SettingStateView,
    target: ResolvedSettingsTarget,
  ): void {
    this.notifications?.publishSetting(type, {
      key: view.key,
      level: target.level,
      tenantId: target.tenantId ?? null,
      isSecret: view.sensitive === true,
    });
  }

  /** Only global-view tenants may see the deployment's (all tenants / environment) values. */
  private canManageGlobal(): boolean {
    return this.globalViews.isGlobalViewsAllowedForTenant(getRequiredTenantId());
  }

  private resolveTarget(level: SettingsLevel, viewTenantId?: string): ResolvedSettingsTarget {
    const homeTenantId = getRequiredTenantId();

    if (level === 'global') {
      if (!this.globalViews.isGlobalViewsAllowedForTenant(homeTenantId)) {
        throw new ForbiddenException('Settings for all tenants are not allowed for this tenant');
      }

      return { level, tenantId: undefined };
    }

    const tenantId = resolveAdminViewTenant(this.globalViews, viewTenantId);

    if (!this.tenants.isValidTenant(tenantId)) {
      throw new NotFoundException(`Unknown tenant: ${tenantId}`);
    }

    return { level, tenantId };
  }
}
