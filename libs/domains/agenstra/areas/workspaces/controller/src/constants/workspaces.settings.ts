import { defineSettings } from '@forepath/shared/backend/util-settings-overrides';

/**
 * Without categories: the entries for the settings page are still in the list of the application, and what protects the
 * network can only be changed in the environment.
 */
export const WORKSPACES_SETTINGS = defineSettings('workspaces', {
  requestTimeout: {
    env: 'REQUEST_TIMEOUT',
    type: 'integer',
    description: 'Time limit in milliseconds for calls to agent managers. Each kind of call has its own default.',
  },
  pingTimeout: {
    env: 'CLIENT_PING_TIMEOUT_MS',
    type: 'integer',
    description: 'How long the list of workspaces waits for the health endpoint of an agent manager, in milliseconds.',
    default: 5000,
    min: 1,
  },
  isolationBatchSize: {
    env: 'ISOLATION_CAPABILITIES_BATCH_SIZE',
    type: 'integer',
    description: 'How many workspaces are asked per run which isolation levels their computers offer.',
    default: 25,
  },
  allowedHosts: {
    env: 'CLIENT_ENDPOINT_ALLOWED_HOSTS',
    type: 'text',
    description:
      'Hosts of agent managers that workspaces may use, separated by commas, or `*`. Required in production.',
  },
  allowsInternalHosts: {
    env: 'CLIENT_ENDPOINT_ALLOW_INTERNAL_HOST',
    type: 'boolean',
    description: 'Allows agent managers in private networks and on this computer.',
    default: false,
  },
  allowsInsecureHttp: {
    env: 'CLIENT_ENDPOINT_ALLOW_INSECURE_HTTP',
    type: 'boolean',
    description: 'Allows agent managers without encryption in production.',
    default: false,
  },
  checksCertificates: {
    env: 'CLIENT_ENDPOINT_TLS_REJECT_UNAUTHORIZED',
    type: 'boolean',
    description: 'Checks the certificates of agent managers. Can only be switched off outside of production.',
    default: true,
  },
  oidcIssuer: {
    env: 'OIDC_ISSUER',
    type: 'text',
    description: 'OpenID provider for workspaces that name none of their own.',
  },
  trustedClientIssuers: {
    env: 'OIDC_TRUSTED_CLIENT_ISSUERS',
    type: 'list',
    description: 'Further OpenID providers that workspaces may use although they are in a private network.',
  },
  nodeEnv: {
    env: 'NODE_ENV',
    type: 'text',
    description: 'Some protections only exist in production, and the lookup of addresses is left out in tests.',
  },
});
