import {
  BILLING_BASE_PRICE_CONFIG_KEY,
  BILLING_FIRST_BASE_PRICE_CONFIG_KEY,
} from '../../catalog/constants/period-price.constants';
import { BILLING_CURRENCY_PRICING_CONFIG_KEY } from '../../utils/subscription-currency-pricing.util';

/**
 * Configuration keys only the platform sets: prices, admin-only plan maps, resources of the platform's provider account
 * and provisioning internals. An order carrying them would change its own price or reach into the platform account.
 */
const PLATFORM_CONTROLLED_CONFIG_KEYS: readonly string[] = [
  BILLING_BASE_PRICE_CONFIG_KEY,
  BILLING_FIRST_BASE_PRICE_CONFIG_KEY,
  BILLING_CURRENCY_PRICING_CONFIG_KEY,
  'serverTypeByProvider',
  'geographyByProvider',
  'diskSizeGb',
  'firewallId',
  'securityGroupId',
  'subnetId',
  'networkSecurityGroupId',
  'sshPublicKey',
];

/** Copy of a customer's requested configuration without platform-controlled keys. */
export function stripPlatformControlledConfig(
  requestedConfig: Record<string, unknown> | null | undefined,
  providers: ReadonlyArray<{ accountScopedConfigKeys?: readonly string[] }> = [],
): Record<string, unknown> {
  const out = { ...(requestedConfig ?? {}) };

  for (const key of [
    ...PLATFORM_CONTROLLED_CONFIG_KEYS,
    ...providers.flatMap((provider) => provider.accountScopedConfigKeys ?? []),
  ]) {
    delete out[key];
  }

  return out;
}
