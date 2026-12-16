import type { IntegratedStackModule } from '../../services/integrated-stack-registry.service';
import { BUILTIN_PROVISIONING_COMPATIBLE_OS_IMAGES } from '../../utils/os-image.utils';
import { assertConsoleAuthenticationConfig } from '../shared/external-auth-config.utils';

import {
  buildAgentControllerUpdateCommand,
  buildBillingProvisioningScript,
  buildProvisioningConfigFromRequest,
} from './agent-controller.utils';

export const AGENSTRA_CONTROLLER_STACK_KEY = 'agenstra-controller';

/** Product config fields the controller stack reads (shown for it in the plan editor and order form). */
export const AGENSTRA_CONTROLLER_PRODUCT_CONFIG_FIELDS = [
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

/** First-party integrated stack: the full Agenstra agent controller (API, console, OpenSearch, Valkey, Postgres). */
export function createAgenstraControllerStackModule(): IntegratedStackModule {
  return {
    key: AGENSTRA_CONTROLLER_STACK_KEY,
    displayName: 'Agenstra Controller',
    description: 'Runs the full agent controller stack.',
    // Pre-rename id; plans and items without a service were controller stacks.
    legacyKeys: ['controller'],
    legacyDefault: true,
    productConfigFields: AGENSTRA_CONTROLLER_PRODUCT_CONFIG_FIELDS,
    authenticationMethods: ['users', 'api-key', 'oidc', 'saml'],
    capabilities: { consoleLink: true },
    compatibleOsImages: BUILTIN_PROVISIONING_COMPATIBLE_OS_IMAGES,
    serviceTabs: [],
    assertOrderConfig: assertConsoleAuthenticationConfig,
    buildUserData: ({ hostname, baseDomain, effectiveConfig }) =>
      buildBillingProvisioningScript(buildProvisioningConfigFromRequest(effectiveConfig, hostname, baseDomain)),
    buildUpdateCommand: buildAgentControllerUpdateCommand,
  };
}
