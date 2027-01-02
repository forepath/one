import {
  assertConsoleAuthenticationConfig,
  BUILTIN_PROVISIONING_COMPATIBLE_OS_IMAGES,
  type IntegratedStackModule,
} from '@forepath/decabill/backend/util-contributor-host';

import {
  AGENSTRA_CONTROLLER_NAME,
  AGENSTRA_CONTROLLER_PRODUCT_CONFIG_FIELDS,
  AGENSTRA_CONTROLLER_STACK_KEY,
} from '../constants/agenstra-controller.constants';
import { buildAgentControllerScriptFromRequest } from '../utils/agent-controller-config.utils';
import { buildAgentControllerProvisioningScript } from '../utils/agent-controller-script.utils';
import { buildAgentControllerUpdateCommand } from '../utils/agent-controller-update.utils';

/** The full Agenstra agent controller (API, console, OpenSearch, Valkey, Postgres). */
export const agenstraControllerStack: IntegratedStackModule = {
  key: AGENSTRA_CONTROLLER_STACK_KEY,
  displayName: AGENSTRA_CONTROLLER_NAME,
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
  buildUserData: ({ hostname, baseDomain, effectiveConfig, letsEncryptEmail }) =>
    buildAgentControllerProvisioningScript(
      buildAgentControllerScriptFromRequest(effectiveConfig, hostname, baseDomain),
      letsEncryptEmail,
    ),
  buildUpdateCommand: buildAgentControllerUpdateCommand,
};
