import { defineSettings } from '@forepath/shared/backend/util-settings-overrides';

import { OPENCODE_KEY } from './opencode.constants';

const category = 'opencode';

/** The schedules of the jobs read the intervals by the name of the variable. */
export const OPENCODE_SETTINGS = defineSettings(OPENCODE_KEY, {
  providersCatalogUrl: {
    env: 'OPENCODE_PROVIDERS_MODELS_DEV_URL',
    type: 'url',
    httpsOnly: true,
    category,
    description: 'Address of the catalog with the model providers.',
  },
  mcpRegistryUrl: {
    env: 'OPENCODE_MCP_REGISTRY_BASE_URL',
    type: 'url',
    httpsOnly: true,
    category,
    description: 'Address of the registry with the MCP servers.',
  },
  providersRefreshInterval: {
    env: 'OPENCODE_PROVIDERS_REFRESH_INTERVAL_MS',
    type: 'duration',
    restartRequired: true,
    category,
    description: 'How often the catalog of model providers is loaded again. 0 switches it off.',
  },
  mcpServersRefreshInterval: {
    env: 'OPENCODE_MCP_SERVERS_REFRESH_INTERVAL_MS',
    type: 'duration',
    restartRequired: true,
    category,
    description: 'How often the catalog of MCP servers is loaded again. 0 switches it off.',
  },
  configSyncInterval: {
    env: 'OPENCODE_CONFIG_SYNC_INTERVAL_MS',
    type: 'duration',
    default: '30000',
    restartRequired: true,
    category,
    description: 'How often waiting configurations are sent to the environments.',
  },
  configSyncBatchSize: {
    env: 'OPENCODE_CONFIG_SYNC_BATCH_SIZE',
    type: 'integer',
    min: 1,
    default: 10,
    category,
    description: 'How many environments get their configuration in one run.',
  },
  layerFilesSyncInterval: {
    env: 'OPENCODE_LAYER_FILES_SYNC_INTERVAL_MS',
    type: 'duration',
    default: '30000',
    restartRequired: true,
    category,
    description: 'How often waiting files are sent to the environments.',
  },
  layerFilesSyncBatchSize: {
    env: 'OPENCODE_LAYER_FILES_SYNC_BATCH_SIZE',
    type: 'integer',
    min: 1,
    default: 20,
    category,
    description: 'How many files are sent in one run.',
  },
  mcpOAuthPublicBaseUrl: {
    env: 'MCP_OAUTH_PUBLIC_BASE_URL',
    type: 'url',
    description:
      'Address under which browsers reach the agent controller after the sign-in to an MCP server. Without it, the address of the request is used.',
  },
  mcpOAuthCallbackSecret: {
    env: 'MCP_OAUTH_CALLBACK_SECRET',
    type: 'secret',
    description: 'Signs the address to which browsers come back after the sign-in to an MCP server.',
  },
});
