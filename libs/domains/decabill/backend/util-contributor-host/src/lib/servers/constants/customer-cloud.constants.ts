/**
 * Customer cloud accounts ("bring your own cloud"): customers store credentials of their own cloud provider
 * accounts (e.g. a Hetzner Cloud project) and run services of plans that allow it in that account instead of the
 * platform account. The account is a further level above the service type's platform provider defaults.
 */

/** Whether a plan lets customers run its services in their own cloud account. */
export enum CustomerCloudAccountMode {
  /** Platform infrastructure only (default, every existing plan). Requested accounts are stripped. */
  PROHIBITED = 'prohibited',
  /** Customers choose platform infrastructure or one of their cloud accounts. */
  OPTIONAL = 'optional',
  /** Customers must run the service in one of their cloud accounts. */
  REQUIRED = 'required',
}

export const CUSTOMER_CLOUD_ACCOUNT_MODES: readonly CustomerCloudAccountMode[] =
  Object.values(CustomerCloudAccountMode);

/** Price set of a catalog item (plan, add-on) for services run in a customer cloud account. */
export enum CustomerCloudPricingMode {
  /** The standard prices apply (default). */
  STANDARD = 'standard',
  /** Own prices for customer cloud services (EUR columns + explicit per-currency catalog prices). */
  CUSTOM = 'custom',
}

export const CUSTOMER_CLOUD_PRICING_MODES: readonly CustomerCloudPricingMode[] =
  Object.values(CustomerCloudPricingMode);

/** Price set a subscription is billed with; frozen at order time (`billing_subscriptions.price_variant`). */
export enum SubscriptionPriceVariant {
  STANDARD = 'standard',
  CUSTOMER_CLOUD = 'customer_cloud',
}

/** Verification state of a cloud account's credentials. */
export enum CustomerCloudAccountStatus {
  /** Never verified (e.g. right after an unverifiable change). */
  UNVERIFIED = 'unverified',
  VALID = 'valid',
  /** The provider rejected the credentials (revoked, wrong project, missing permissions). */
  INVALID = 'invalid',
}

/** Client-safe reason codes of a failed verification (never raw provider responses). */
export enum CustomerCloudVerificationError {
  REJECTED = 'credentials_rejected',
  /** Valid token without write permission (servers cannot be created). */
  READ_ONLY = 'credentials_read_only',
  /** Registrars that only accept listed addresses: the customer has to add ours. */
  IP_NOT_ALLOWED = 'ip_not_allowed',
  MISSING = 'credentials_missing',
  UNREACHABLE = 'provider_unreachable',
  /** Token rotation: running services of the account are not visible with the new credentials. */
  PROJECT_MISMATCH = 'project_mismatch',
  UNSUPPORTED = 'provider_unsupported',
}

/** Requested-config / config-snapshot key carrying the chosen cloud account id (orders, carts, offers). */
export const CUSTOMER_CLOUD_ACCOUNT_CONFIG_KEY = 'customerCloudAccountId';

/**
 * Marker key in a provider defaults map resolved from a customer cloud account: env fallback (platform tokens from
 * `process.env`) is never allowed for it. Never persisted (service type defaults are whitelisted by env key).
 */
export const STRICT_PROVIDER_CREDENTIALS_KEY = '__decabillCustomerCloudCredentials';

/** Error code when a customer activates or deletes a cloud or DNS account that staff locked. */
export const CUSTOMER_ACCOUNT_LOCKED_CODE = 'customer_account_locked';

/** Upper bound of cloud accounts per customer (abuse protection). */
export const CUSTOMER_CLOUD_ACCOUNTS_MAX_PER_CUSTOMER = 50;

/** Teardown attempts against a customer cloud account before the server is left in the customer's cloud. */
export const CUSTOMER_CLOUD_TEARDOWN_MAX_ATTEMPTS = 3;

export const CUSTOMER_CLOUD_ACCOUNT_NAME_MAX_LENGTH = 100;

/** Max length of one credential value (provider API tokens are far shorter). */
export const CUSTOMER_CLOUD_CREDENTIAL_MAX_LENGTH = 512;

export function normalizeCustomerCloudAccountMode(value: unknown): CustomerCloudAccountMode {
  return CUSTOMER_CLOUD_ACCOUNT_MODES.includes(value as CustomerCloudAccountMode)
    ? (value as CustomerCloudAccountMode)
    : CustomerCloudAccountMode.PROHIBITED;
}

export function normalizeCustomerCloudPricingMode(value: unknown): CustomerCloudPricingMode {
  return CUSTOMER_CLOUD_PRICING_MODES.includes(value as CustomerCloudPricingMode)
    ? (value as CustomerCloudPricingMode)
    : CustomerCloudPricingMode.STANDARD;
}

export function isCustomerCloudVariant(value: unknown): boolean {
  return value === SubscriptionPriceVariant.CUSTOMER_CLOUD;
}

/** Limit for writes and checks of accounts of customers, because they call the provider. Per person. */
export const CUSTOMER_CLOUD_ACCOUNT_WRITE_THROTTLE = { default: { limit: 20, ttl: 60_000 } };
