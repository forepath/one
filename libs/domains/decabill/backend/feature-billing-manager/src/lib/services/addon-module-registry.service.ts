import { Injectable } from '@nestjs/common';
import type { MigrationInterface } from 'typeorm';

import type { DeclaredMeterDefinition } from '../dto/declared-meter.dto';
import type { MeterCollectContext, MeterCollectSample } from '../dto/meter-collect.types';
import type { MetricChart, MetricQuery } from '../metrics/service-metrics.types';
import type { DeclaredChildAddon } from '../utils/addon-children.utils';
import type { AddonConfigFieldDefinition } from '../utils/addon-config.utils';
import type { BillingNotificationSink } from '../utils/billing-notification-sink.types';
import type { ContributorJobDefinition } from '../utils/contributor-job.types';
import type { ProviderSettingDefinition } from '../utils/provider-settings.types';
import type { ServiceTabDefinition } from '../utils/service-detail-tabs.utils';

export interface AddonLifecycleContext {
  subscriptionId: string;
  subscriptionItemId?: string;
  addonId: string;
  addonKey: string;
  provider: string;
  providerReference?: string;
  configSnapshot?: Record<string, unknown>;
  hostname?: string;
  /**
   * Teardown only: `deactivation` when the add-on is removed from a running service (mid-life), `subscription-teardown`
   * when the whole subscription ends (its server is deleted right after, so remote cleanup is pointless).
   */
  teardownReason?: 'deactivation' | 'subscription-teardown';
  /**
   * Module sink bound to this module and service: `notify({ code: '<moduleKey>.<code>', severity, params })` publishes
   * `addon.notice` to the service owner (and staff). Optional: absent in tests and older hosts.
   */
  notify?: BillingNotificationSink;
}

/** Context of a metrics request for one active module add-on of a service. */
export interface AddonMetricsContext extends AddonLifecycleContext {
  subscriptionItemId: string;
}

/** @deprecated Prefer ServiceTabDefinition — kept as an alias for addon module typing. */
export type AddonServiceTabDefinition = ServiceTabDefinition;

export interface BillingAddonModule {
  readonly key: string;
  readonly displayName: string;
  /**
   * Declared config fields (like provider envDefaultFields / script env vars).
   * Persisted onto the catalog addon `configSchema` at create/update; admins set defaults only.
   */
  readonly configFields?: AddonConfigFieldDefinition[];
  /**
   * Required usage meters declared by the module implementation.
   * Sideloaded onto the catalog addon as non-removable attachments.
   */
  readonly meters?: DeclaredMeterDefinition[];
  /**
   * Additional service-detail tabs registered when a subscription has this module addon active.
   */
  readonly serviceTabs?: AddonServiceTabDefinition[];
  /**
   * Child addons (by catalog addon key) selected together with this module addon. Shown locked in the admin UI;
   * admins may add further children on the catalog addon.
   */
  readonly childAddons?: DeclaredChildAddon[];
  /**
   * Periodic worker jobs for this module. Code modules only (not declarative script jsonb).
   */
  readonly jobs?: ContributorJobDefinition[];
  /**
   * Extra SQL migrations applied after host TypeORM migrations.
   * Plugin entity classes are not injected into TypeORM `forRoot`.
   */
  readonly migrations?: Array<new () => MigrationInterface>;
  provision(ctx: AddonLifecycleContext): Promise<void>;
  teardown(ctx: AddonLifecycleContext): Promise<void>;
  /**
   * Optional pull hook for meters with collectionIntervalMs.
   * Invoked by the meter-collect job when due; omit to keep meters push-only.
   */
  collectMeters?(ctx: MeterCollectContext): Promise<MeterCollectSample[]>;
  /**
   * Optional standard metric charts for a service with this add-on active (shown in the service's Monitoring section,
   * rendered by the console; no frontend code needed). Output is validated; failures show as "not available".
   */
  getMetrics?(ctx: AddonMetricsContext, query: MetricQuery): Promise<MetricChart[]>;
  /**
   * Console settings of the module (Administration → Settings → Providers → Add-ons, grouped by `displayName`), with
   * the same rules as provider settings. Read them per call inside the tenant context.
   */
  readonly settings?: readonly ProviderSettingDefinition[];
  /**
   * Integrated (first-party) add-on: Decabill keeps one catalog add-on for this module in every tenant. It is created
   * on startup when missing (an existing catalog add-on of the module is adopted), stays active and cannot be deleted;
   * its identity (key, implementation type, module key) is locked, everything else stays configurable by admins.
   * Being in the catalog does not offer it anywhere: admins still attach it to plans.
   */
  readonly integratedCatalogAddon?: IntegratedCatalogAddonDefinition;
  /**
   * Called after a service plan's defaults were prepared for saving (create / update), for modules that react to plan
   * changes. Must not change the defaults.
   */
  onPlanSaved?(ctx: AddonPlanContext): Promise<void>;
  /**
   * Small JSON summary of the module for one service, embedded in the item detail (`addonSummaries[moduleKey]`)
   * while the add-on is active. Keep it cheap: cached values only, no remote calls.
   */
  getServiceSummary?(ctx: AddonMetricsContext): Promise<Record<string, unknown> | null>;
}

/** Seed of an integrated module's catalog add-on (only used when the tenant has none yet). */
export interface IntegratedCatalogAddonDefinition {
  /** Catalog key (unique per tenant), usually the module key. */
  key: string;
  name: string;
  description?: string;
  /** Compatible OS images of the created catalog add-on (admins may change them later). Omitted = every image. */
  compatibleOsImages?: readonly string[];
}

/** Plan being saved (`providerConfigDefaults` after addon list reconciliation). */
export interface AddonPlanContext {
  providerConfigDefaults: Record<string, unknown>;
}

/**
 * Registry of dynamically loaded addon modules (DYNAMIC_ADDON_MODULES) and builtins.
 */
@Injectable()
export class AddonModuleRegistryService {
  private readonly modules = new Map<string, BillingAddonModule>();

  register(module: BillingAddonModule): void {
    this.modules.set(module.key, module);
  }

  get(key: string): BillingAddonModule | undefined {
    return this.modules.get(key);
  }

  has(key: string): boolean {
    return this.modules.has(key);
  }

  list(): BillingAddonModule[] {
    return Array.from(this.modules.values());
  }
}
