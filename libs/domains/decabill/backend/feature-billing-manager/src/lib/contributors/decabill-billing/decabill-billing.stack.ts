import type { IntegratedStackModule } from '../../services/integrated-stack-registry.service';
import { BUILTIN_PROVISIONING_COMPATIBLE_OS_IMAGES } from '../../utils/os-image.utils';
import { assertConsoleAuthenticationConfig } from '../shared/external-auth-config.utils';

import {
  buildDecabillBillingProvisioningScript,
  buildDecabillBillingScriptFromRequest,
  buildDecabillBillingUpdateCommand,
} from './decabill-billing.utils';

export const DECABILL_BILLING_STACK_KEY = 'decabill-billing';

/** Product config fields the Decabill stack reads (shown for it in the plan editor and order form). */
export const DECABILL_BILLING_PRODUCT_CONFIG_FIELDS = [
  'authenticationMethod',
  'staticApiKey',
  'smtp',
  'oidc',
  'saml',
  'disableSignup',
  'disableForceLogin2fa',
  'hetznerApiToken',
  'digitaloceanApiToken',
] as const;

/** First-party integrated stack: the Decabill billing manager and console. */
export function createDecabillBillingStackModule(): IntegratedStackModule {
  return {
    key: DECABILL_BILLING_STACK_KEY,
    displayName: 'Decabill Billing',
    description: 'Runs the Decabill billing manager and console stack.',
    productConfigFields: DECABILL_BILLING_PRODUCT_CONFIG_FIELDS,
    authenticationMethods: ['users', 'api-key', 'oidc', 'saml'],
    capabilities: { consoleLink: true },
    compatibleOsImages: BUILTIN_PROVISIONING_COMPATIBLE_OS_IMAGES,
    serviceTabs: [],
    assertOrderConfig: assertConsoleAuthenticationConfig,
    buildUserData: ({ hostname, baseDomain, effectiveConfig }) =>
      buildDecabillBillingProvisioningScript(
        buildDecabillBillingScriptFromRequest(effectiveConfig, hostname, baseDomain),
      ),
    buildUpdateCommand: buildDecabillBillingUpdateCommand,
  };
}
