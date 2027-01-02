import type { ServiceKind } from './service-kind.utils';

import type { DeclaredMeterDefinition } from '../metrics/declared-meter.dto';

export interface ProviderEnvDefaultField {
  envKey: string;
  label: string;
  sensitive: boolean;
  type: 'string';
  /** Whether the provider is unusable without this field. Unset: only the first field is required. */
  required?: boolean;
}

/**
 * DTO for a billing provider detail returned by GET /service-types/providers.
 * Describes a provisioning provider (e.g. Hetzner) with id, display name, and optional config schema.
 */
export class ProviderDetailDto {
  /**
   * Provider identifier (e.g. hetzner). Used as the value for service type provider field.
   */
  id!: string;

  /**
   * Human-readable display name (e.g. Hetzner).
   */
  displayName!: string;

  /**
   * What the provider delivers: `server` (default) or `domain` (registrars, see `BillingProviderModule.domains`).
   */
  serviceKind?: ServiceKind;

  /**
   * Compatibility group for interchangeable providers on one service type.
   * Providers without a group are only compatible with themselves.
   */
  compatibilityGroup?: string;

  /**
   * Optional JSON schema for provider-specific configuration when creating subscriptions.
   */
  configSchema?: Record<string, unknown>;

  /**
   * Platform env vars that can be overridden per service type (e.g. HETZNER_API_TOKEN).
   */
  envDefaultFields?: ProviderEnvDefaultField[];

  /**
   * Region used when neither the plan nor the order names one.
   */
  defaultRegion?: string;

  /**
   * Server type used when neither the plan nor the order names one.
   */
  defaultServerType?: string;

  /**
   * Whether a complete credential set is available for the caller's context (service type overrides or platform
   * settings). Response only; providers without credential fields are always configured.
   */
  credentialsConfigured?: boolean;

  /**
   * When true, plans for this provider may offer customer-selectable addons.
   * Omitted / false for providers that lack provision/teardown or cloud-init append hooks.
   */
  supportsAddons?: boolean;

  /**
   * When true, in-place server type upgrades are supported for this provider.
   * Fail-closed: omitted / false means upgrades are not offered.
   */
  supportsServerTypeUpgrade?: boolean;

  /**
   * When true, in-place server type downgrades are supported for this provider.
   * Fail-closed: omitted / false means downgrades are not offered.
   */
  supportsServerTypeDowngrade?: boolean;

  /**
   * When true, servers of this provider reach the public billing API while booting, so cloud-init user data can be
   * delivered as a small bootstrap stub that fetches the full script (no provider user data size limit).
   * Fail-closed: omitted / false keeps the full script in the provider's user data field.
   */
  supportsRemoteUserData?: boolean;

  /**
   * When true, servers of this provider can run the Decabill node agent (installed through the provider's user data,
   * outbound https to the billing API). Agent delivery is used when `BILLING_NODE_AGENT_DELIVERY` is on.
   * Fail-closed: omitted / false keeps cloud-init delivery.
   */
  supportsNodeAgent?: boolean;

  /**
   * When true, the provider offers an OS image catalog (`getOsImages` module hook) and provisions the image passed
   * as `osImage` / `osImageProviderRef`. Plans may then let customers choose the operating system.
   * Fail-closed: omitted / false means the provider provisions its own default image and no selection is offered.
   */
  supportsOsImageSelection?: boolean;

  /**
   * When true, customers may run services of this provider in their own cloud account (credentials from
   * `envDefaultFields`, verified through the `verifyCredentials` module hook). Fail-closed: omitted / false.
   */
  supportsCustomerCloudAccounts?: boolean;

  /**
   * Provider config keys referring to resources of the platform account (e.g. Hetzner `firewallId`); removed from the
   * configuration of services that run in a customer cloud account.
   */
  accountScopedConfigKeys?: readonly string[];

  /**
   * When true, server types and their prices depend on the region, and the system disk is billed by its size. Plans
   * without daily price recalculation then use the prices of their default region.
   */
  hasRegionalCatalog?: boolean;

  /**
   * Required usage meters declared by the provider (or product) implementation.
   * Sideloaded onto service types as non-removable attachments.
   */
  meters?: DeclaredMeterDefinition[];
}
