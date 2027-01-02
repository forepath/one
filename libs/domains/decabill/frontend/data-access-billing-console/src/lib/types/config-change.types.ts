import type { ChildAddonLink } from './billing.types';

/**
 * Mid-life configuration change of an active subscription.
 * Mirrors the backend contract in the billing manager OpenAPI spec.
 */

/** Stable machine-readable rejection codes returned by the config-change endpoints. */
export const CONFIG_CHANGE_ERROR_CODES = [
  'CONFIG_CHANGE_NOT_ELIGIBLE',
  'CONFIG_CHANGE_NOOP',
  'CONFIG_CHANGE_SERVER_TYPE_UNSUPPORTED',
  'CONFIG_CHANGE_SERVER_TYPE_LATERAL_UNSUPPORTED',
  'CONFIG_CHANGE_ADDON_INVALID',
  'CONFIG_CHANGE_ADDON_REQUIRED',
  'CONFIG_CHANGE_ADDON_CONFIG_IMMUTABLE',
  'CONFIG_CHANGE_FAILED',
  'ADDON_GUARD_REFUSED',
] as const;

export type ConfigChangeErrorCode = (typeof CONFIG_CHANGE_ERROR_CODES)[number];

export type ConfigChangeStatus = 'pending' | 'processing' | 'completed' | 'failed';

export type ConfigChangeBillingOutcome = 'none' | 'charged' | 'credited' | 'deferred';

export type ConfigChangeDisclaimerKind = 'charge' | 'credit' | 'none';

export interface ConfigChangeRequest {
  /** Target provider server type; must be offered by the plan. Location is not changeable. */
  serverType?: string;
  addAddonIds?: string[];
  removeAddonIds?: string[];
  /** Per-addon config keyed by addon id; only allowed for addons being added. */
  addonConfigs?: Record<string, Record<string, string>>;
}

export interface ConfigChangeEligibility {
  canRequestChange: boolean;
  /** Populated when `canRequestChange` is false. */
  reasonCode?: ConfigChangeErrorCode | null;
  reason?: string | null;
  hasPendingChange: boolean;
  /** Effective cloud provider for this subscription (configSnapshot, then service-type primary). */
  provider?: string | null;
  /** Own cloud account the service runs in; its catalog lists the server types. */
  customerCloudAccountId?: string | null;
  /** Region of the server; server type prices can depend on it. */
  region?: string | null;
  currentServerType?: string | null;
  /** Canonical operating system image of the server (e.g. `ubuntu-26.04`); read-only. */
  currentOsImage?: string | null;
  /** Empty without the choice, or for every server type (`allowsAnyServerType`). */
  allowedServerTypes: string[];
  /** The plan restricts nothing; missing while the API is older than the console. */
  allowsAnyServerType?: boolean;
  supportsServerTypeUpgrade: boolean;
  supportsServerTypeDowngrade: boolean;
  /** Addon ids the plan offers that are not active on the subscription yet. */
  availableAddonIds: string[];
  activeAddonIds: string[];
  /** Child addons of the subscription's provisioning option; mandatory ones cannot be removed. */
  provisioningChildAddons?: ChildAddonLink[];
  /**
   * Active add-ons that cannot be removed on their own (required by another active module, or refused by the module);
   * `reason` is display text.
   */
  lockedAddons?: ConfigChangeLockedAddon[];
}

export interface ConfigChangeLockedAddon {
  addonId: string;
  code: ConfigChangeErrorCode | string;
  reason: string;
}

export interface ConfigChangeAmounts {
  currency: string;
  currentPeriodNet: number;
  newPeriodNet: number;
  periodDeltaNet: number;
  /** Net correction settled with the change; positive is charged, negative is credited. */
  immediateAdjustmentNet: number;
  /** The running period is on an invoice already (only plans billed in advance). */
  periodInvoiced?: boolean;
  /** Share of the current billing period still unconsumed, in [0, 1]. */
  remainingPeriodRatio: number;
  /** Setup fees of the added add-ons (net), charged once on the next invoice. */
  setupNet?: number;
  /** Plan price per period during the first interval after a server type change, when the plan has a first rate. */
  firstPeriodNet?: number;
}

export interface ConfigChangeDisclaimer {
  kind: ConfigChangeDisclaimerKind;
  effectiveAt: string;
  notes: string[];
}

export interface ConfigChangeDiscount {
  redemptionId: string;
  code: string;
  advantageType: string;
  remainingBillingPeriods?: number | null;
  remainingAmountNet?: number | null;
}

export interface ConfigChangePreviewResponse {
  eligibility: ConfigChangeEligibility;
  amounts: ConfigChangeAmounts;
  disclaimer: ConfigChangeDisclaimer;
  /** Active promotions that keep applying after the change. */
  discounts: ConfigChangeDiscount[];
}

export interface ConfigChangeResponse {
  id: string;
  status: ConfigChangeStatus;
  errorCode?: string | null;
  errorMessage?: string | null;
  appliedSteps: string[];
  billingOutcome?: ConfigChangeBillingOutcome | null;
  requestedAt: string;
  processedAt?: string | null;
}

/** Normalized failure of a config-change call: raw message plus the stable code when present. */
export interface ConfigChangeFailure {
  message: string;
  code: ConfigChangeErrorCode | null;
}
