import {
  assertConsoleAuthenticationConfig,
  assertManagerAuthenticationConfig,
  BUILTIN_PROVISIONING_COMPATIBLE_OS_IMAGES,
  type IntegratedStackModule,
} from '@forepath/decabill/backend/util-contributor-host';

const userData = (stack: string, hostname: string): string =>
  Buffer.from(`#!/bin/bash\n# ${stack} on ${hostname}\n`).toString('base64');

/** A product with a console, with the keys that older plans contain. */
export const CONSOLE_STACK: IntegratedStackModule = {
  key: 'agenstra-controller',
  displayName: 'Agenstra Controller',
  description: 'Runs the full agent controller stack.',
  legacyKeys: ['controller'],
  legacyDefault: true,
  productConfigFields: ['authenticationMethod', 'staticApiKey', 'smtp', 'oidc', 'saml', 'disableSignup'],
  authenticationMethods: ['users', 'api-key', 'oidc', 'saml'],
  capabilities: { consoleLink: true },
  compatibleOsImages: BUILTIN_PROVISIONING_COMPATIBLE_OS_IMAGES,
  assertOrderConfig: assertConsoleAuthenticationConfig,
  buildUserData: ({ hostname }) => userData('agent-controller', hostname),
};

/** A product without accounts, which changes the configuration of an order. */
export const HEADLESS_STACK: IntegratedStackModule = {
  key: 'agenstra-manager',
  displayName: 'Agenstra Manager',
  description: 'Runs the agent manager only.',
  legacyKeys: ['manager'],
  productConfigFields: ['authenticationMethod', 'staticApiKey', 'smtp', 'oidc', 'git'],
  authenticationMethods: ['api-key', 'oidc'],
  capabilities: {},
  compatibleOsImages: BUILTIN_PROVISIONING_COMPATIBLE_OS_IMAGES,
  prepareOrderConfig: (config) => {
    if (config['authenticationMethod'] === 'users') config['authenticationMethod'] = 'api-key';
  },
  assertOrderConfig: assertManagerAuthenticationConfig,
  buildUserData: ({ hostname }) => userData('agent-manager', hostname),
};
