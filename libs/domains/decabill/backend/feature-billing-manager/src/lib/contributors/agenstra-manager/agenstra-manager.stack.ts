import type { IntegratedStackModule } from '../../services/integrated-stack-registry.service';
import { BUILTIN_PROVISIONING_COMPATIBLE_OS_IMAGES } from '../../utils/os-image.utils';
import { assertManagerAuthenticationConfig } from '../shared/external-auth-config.utils';

import {
  buildAgentManagerProvisioningScript,
  buildAgentManagerScriptFromRequest,
  buildAgentManagerUpdateCommand,
} from './agent-manager.utils';

export const AGENSTRA_MANAGER_STACK_KEY = 'agenstra-manager';

/** Product config fields the manager stack reads (shown for it in the plan editor and order form). */
export const AGENSTRA_MANAGER_PRODUCT_CONFIG_FIELDS = [
  'authenticationMethod',
  'staticApiKey',
  'smtp',
  'oidc',
  'git',
] as const;

/** The manager has no user accounts: `users` (the console default) becomes `api-key`. */
export function prepareAgenstraManagerOrderConfig(effectiveConfig: Record<string, unknown>): void {
  if (effectiveConfig['authenticationMethod'] === 'users') {
    effectiveConfig['authenticationMethod'] = 'api-key';
  }
}

/** First-party integrated stack: the Agenstra agent manager only (gVisor sandboxed agents). */
export function createAgenstraManagerStackModule(): IntegratedStackModule {
  return {
    key: AGENSTRA_MANAGER_STACK_KEY,
    displayName: 'Agenstra Manager',
    description: 'Runs the agent manager only.',
    legacyKeys: ['manager'],
    productConfigFields: AGENSTRA_MANAGER_PRODUCT_CONFIG_FIELDS,
    authenticationMethods: ['api-key', 'oidc'],
    capabilities: {},
    compatibleOsImages: BUILTIN_PROVISIONING_COMPATIBLE_OS_IMAGES,
    serviceTabs: [],
    prepareOrderConfig: prepareAgenstraManagerOrderConfig,
    assertOrderConfig: assertManagerAuthenticationConfig,
    buildUserData: ({ hostname, baseDomain, effectiveConfig }) =>
      buildAgentManagerProvisioningScript(buildAgentManagerScriptFromRequest(effectiveConfig, hostname, baseDomain)),
    buildUpdateCommand: buildAgentManagerUpdateCommand,
  };
}
