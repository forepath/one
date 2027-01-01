import { Injectable } from '@nestjs/common';
import type { MigrationInterface } from 'typeorm';

import type { DomainRegistrarApi } from '../contributors/shared/domain-registrar.types';
import type { DeclaredMeterDefinition } from '../dto/declared-meter.dto';
import type { MeterCollectContext, MeterCollectSample } from '../dto/meter-collect.types';
import type { OsImageDto } from '../dto/os-image.dto';
import type { ProviderLocationDto } from '../dto/provider-location.dto';
import type { ServerTypeDto } from '../dto/server-type.dto';
import type { DeclaredAlertRule } from '../metrics/alert-rules.types';
import type { MetricChart, MetricQuery } from '../metrics/service-metrics.types';
import type { ContributorJobDefinition } from '../utils/contributor-job.types';
import type { ProvisioningCredentials } from '../utils/provider-env-defaults.utils';
import type { ProviderSettingDefinition } from '../utils/provider-settings.types';
import type { ServerInfo } from '../utils/provisioning.utils';

export interface ServerTypeCatalogOptions {
  region?: string;
  /** System disk size of the plan in GB (providers that bill the disk separately add it to the price). */
  diskSizeGb?: number;
}

export interface ProviderAvailabilityParams {
  region: string;
  serverType: string;
  providerDefaults?: Record<string, string>;
}

export interface ProviderAvailabilityResult {
  isAvailable: boolean;
  reason?: string;
  alternatives?: Record<string, unknown>;
  rawResponse?: Record<string, unknown>;
}

/** Result of verifying customer cloud account credentials (client-safe error code, never raw provider text). */
export interface ProviderCredentialsVerification {
  valid: boolean;
  /** `CustomerCloudVerificationError` value when invalid. */
  error?: string;
}

export interface ProviderChangeServerTypeOptions {
  isUpgrade?: boolean;
  credentials?: ProvisioningCredentials;
  sshPrivateKey?: string;
}

/**
 * Provider state captured when a service is suspended and handed back on unsuspend (e.g. whether the server was
 * running). Stored on the subscription item (`suspension_state`); must stay JSON-serializable and secret-free.
 */
export interface ProviderSuspensionState {
  /** Whether the server was powered on when it was suspended (restored on unsuspend). */
  wasRunning?: boolean;
  /** Raw provider status at suspension time. */
  previousStatus?: string | null;
  [key: string]: unknown;
}

/**
 * Runtime provider module: meter collection and optional cloud provisioning hooks.
 * Distinct from ProviderDetailDto metadata (DYNAMIC_BILLING_PROVIDER_METADATA).
 * First-party provisioners implement provisioning hooks; meter-only DYNAMIC modules may omit them.
 */
export interface BillingProviderModule {
  /** Matches provider metadata id (hetzner, digital-ocean, …). */
  readonly id: string;
  /** Console settings (credentials etc.), shown under Administration → Settings → Providers. */
  readonly settings?: readonly ProviderSettingDefinition[];
  /**
   * Optional declared meters for interval resolution / sync helpers.
   * Catalog sync still prefers metadata meters when present on ProviderDetailDto.
   */
  readonly meters?: DeclaredMeterDefinition[];
  collectMeters(ctx: MeterCollectContext): Promise<MeterCollectSample[]>;
  readonly jobs?: ContributorJobDefinition[];
  readonly migrations?: Array<new () => MigrationInterface>;
  /** Domain side of a registrar (providers with `serviceKind: 'domain'`); such providers have no server hooks. */
  readonly domains?: DomainRegistrarApi;
  provision?(config: Record<string, unknown>, credentials?: ProvisioningCredentials): Promise<{ serverId: string }>;
  deprovision?(serverId: string, credentials?: ProvisioningCredentials): Promise<void>;
  getServerInfo?(serverId: string, credentials?: ProvisioningCredentials): Promise<ServerInfo | null>;
  startServer?(serverId: string, credentials?: ProvisioningCredentials): Promise<void>;
  stopServer?(serverId: string, credentials?: ProvisioningCredentials): Promise<void>;
  restartServer?(serverId: string, credentials?: ProvisioningCredentials): Promise<void>;
  changeServerType?(serverId: string, serverType: string, options?: ProviderChangeServerTypeOptions): Promise<void>;
  /**
   * Suspends a deployed service (servers: power off) and returns the state needed to restore it. Optional: services of
   * providers without the hook are suspended in Decabill only (customer actions blocked, nothing changes at the provider).
   */
  suspendServer?(serverId: string, credentials?: ProvisioningCredentials): Promise<ProviderSuspensionState>;
  /** Lifts a suspension using the state returned by `suspendServer` (servers: restore the original power state). */
  unsuspendServer?(
    serverId: string,
    state: ProviderSuspensionState,
    credentials?: ProvisioningCredentials,
  ): Promise<void>;
  /**
   * Optional server metrics (standard charts) read live from the provider for the given window. Providers without the
   * hook simply show no provider metrics. Failures are shown as "not available" (never break the page).
   */
  getServerMetrics?(
    serverId: string,
    query: MetricQuery,
    credentials?: ProvisioningCredentials,
  ): Promise<MetricChart[]>;
  /**
   * Predefined alert rules for servers of this provider. Evaluated only on services with the Alerts add-on active;
   * customers can switch them off but not change them.
   */
  readonly alertRules?: readonly DeclaredAlertRule[];
  getLocations?(providerDefaults?: Record<string, string>): Promise<ProviderLocationDto[]>;
  /**
   * Server types with prices. With `options.region` only the types offered there, at that region's price; without it
   * the full list at the provider's reference price.
   */
  getServerTypes?(
    providerDefaults?: Record<string, string>,
    options?: ServerTypeCatalogOptions,
  ): Promise<ServerTypeDto[]>;
  /**
   * Optional OS image catalog (provider-neutral canonical ids mapped to provider image references). Providers without
   * the hook provision their own default image and offer no OS selection. `provision` then receives `osImage`
   * (canonical id) and `osImageProviderRef` (the catalog's `providerImage`) in its config.
   */
  getOsImages?(providerDefaults?: Record<string, string>): Promise<OsImageDto[]>;
  /**
   * ISO 4217 currency of the prices returned by `getServerTypes` (e.g. `USD` for DigitalOcean). Missing means EUR.
   * Plans and subscriptions are EUR: other currencies are converted at today's ECB rate (ProviderServerTypesService).
   */
  readonly catalogCurrency?: string;
  /** True when the public IPv4 is assigned after the create call returned; provisioning then waits for it. */
  readonly assignsPublicIpLate?: boolean;
  checkAvailability?(params: ProviderAvailabilityParams): Promise<ProviderAvailabilityResult>;
  /**
   * Verifies credentials of a customer cloud account without side effects: valid, and allowed to create servers
   * (read-only tokens are rejected). Required for providers that set `supportsCustomerCloudAccounts`.
   */
  verifyCredentials?(credentials: ProvisioningCredentials): Promise<ProviderCredentialsVerification>;
}

/**
 * Registry of runtime billing provider modules (first-party contributors + DYNAMIC_BILLING_PROVIDER_MODULES).
 */
@Injectable()
export class ProviderModuleRegistryService {
  private readonly modules = new Map<string, BillingProviderModule>();

  register(module: BillingProviderModule): void {
    this.modules.set(module.id, module);
  }

  get(id: string): BillingProviderModule | undefined {
    return this.modules.get(id);
  }

  has(id: string): boolean {
    return this.modules.has(id);
  }

  supportsProvisioning(id: string): boolean {
    return typeof this.get(id)?.provision === 'function';
  }

  list(): BillingProviderModule[] {
    return Array.from(this.modules.values());
  }
}
