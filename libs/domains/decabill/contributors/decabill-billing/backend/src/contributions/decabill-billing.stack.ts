import {
  assertConsoleAuthenticationConfig,
  BUILTIN_PROVISIONING_COMPATIBLE_OS_IMAGES,
  type IntegratedStackModule,
} from '@forepath/decabill/backend/util-contributor-host';

import {
  DECABILL_BILLING_NAME,
  DECABILL_BILLING_PRODUCT_CONFIG_FIELDS,
  DECABILL_BILLING_STACK_KEY,
} from '../constants/decabill-billing.constants';
import { buildDecabillBillingScriptFromRequest } from '../utils/decabill-billing-config.utils';
import { buildDecabillBillingProvisioningScript } from '../utils/decabill-billing-script.utils';
import { buildDecabillBillingUpdateCommand } from '../utils/decabill-billing-update.utils';

/** The Decabill billing manager and console. */
export const decabillBillingStack: IntegratedStackModule = {
  key: DECABILL_BILLING_STACK_KEY,
  displayName: DECABILL_BILLING_NAME,
  description: 'Runs the Decabill billing manager and console stack.',
  productConfigFields: DECABILL_BILLING_PRODUCT_CONFIG_FIELDS,
  authenticationMethods: ['users', 'api-key', 'oidc', 'saml'],
  capabilities: { consoleLink: true },
  compatibleOsImages: BUILTIN_PROVISIONING_COMPATIBLE_OS_IMAGES,
  serviceTabs: [],
  assertOrderConfig: assertConsoleAuthenticationConfig,
  buildUserData: ({ hostname, baseDomain, effectiveConfig, letsEncryptEmail }) =>
    buildDecabillBillingProvisioningScript(
      buildDecabillBillingScriptFromRequest(effectiveConfig, hostname, baseDomain),
      letsEncryptEmail,
    ),
  buildUpdateCommand: buildDecabillBillingUpdateCommand,
};
