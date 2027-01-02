import {
  assertManagerAuthenticationConfig,
  BUILTIN_PROVISIONING_COMPATIBLE_OS_IMAGES,
  type IntegratedStackModule,
} from '@forepath/decabill/backend/util-contributor-host';

import {
  AGENSTRA_MANAGER_NAME,
  AGENSTRA_MANAGER_PRODUCT_CONFIG_FIELDS,
  AGENSTRA_MANAGER_STACK_KEY,
} from '../constants/agenstra-manager.constants';
import {
  buildAgentManagerScriptFromRequest,
  prepareAgenstraManagerOrderConfig,
} from '../utils/agent-manager-config.utils';
import { buildAgentManagerProvisioningScript } from '../utils/agent-manager-script.utils';
import { buildAgentManagerUpdateCommand } from '../utils/agent-manager-update.utils';

/** The Agenstra agent manager only (gVisor sandboxed agents). */
export const agenstraManagerStack: IntegratedStackModule = {
  key: AGENSTRA_MANAGER_STACK_KEY,
  displayName: AGENSTRA_MANAGER_NAME,
  description: 'Runs the agent manager only.',
  legacyKeys: ['manager'],
  productConfigFields: AGENSTRA_MANAGER_PRODUCT_CONFIG_FIELDS,
  authenticationMethods: ['api-key', 'oidc'],
  capabilities: {},
  compatibleOsImages: BUILTIN_PROVISIONING_COMPATIBLE_OS_IMAGES,
  serviceTabs: [],
  prepareOrderConfig: prepareAgenstraManagerOrderConfig,
  assertOrderConfig: assertManagerAuthenticationConfig,
  buildUserData: ({ hostname, baseDomain, effectiveConfig, letsEncryptEmail }) =>
    buildAgentManagerProvisioningScript(
      buildAgentManagerScriptFromRequest(effectiveConfig, hostname, baseDomain),
      letsEncryptEmail,
    ),
  buildUpdateCommand: buildAgentManagerUpdateCommand,
};
