import type { SettingCategoryLabel, SettingLabel } from '@forepath/shared/frontend/util-contributor-ui';

export const OPENCODE_SETTING_CATEGORY_LABELS: Record<string, SettingCategoryLabel> = {
  opencode: {
    icon: 'cpu',
    section: $localize`:@@opencode-section-runtime:Runtime`,
    label: $localize`:@@opencode-category-opencode:Agent configuration`,
  },
};

export const OPENCODE_SETTING_LABELS: Record<string, SettingLabel> = {
  OPENCODE_PROVIDERS_MODELS_DEV_URL: {
    title: $localize`:@@opencode-title-OPENCODE_PROVIDERS_MODELS_DEV_URL:Model catalog URL`,
    description: $localize`:@@opencode-description-OPENCODE_PROVIDERS_MODELS_DEV_URL:HTTPS source of the provider and model catalog.`,
  },
  OPENCODE_MCP_REGISTRY_BASE_URL: {
    title: $localize`:@@opencode-title-OPENCODE_MCP_REGISTRY_BASE_URL:MCP registry URL`,
    description: $localize`:@@opencode-description-OPENCODE_MCP_REGISTRY_BASE_URL:HTTPS base URL of the MCP server registry.`,
  },
  OPENCODE_PROVIDERS_REFRESH_INTERVAL_MS: {
    title: $localize`:@@opencode-title-OPENCODE_PROVIDERS_REFRESH_INTERVAL_MS:Model catalog refresh`,
    description: $localize`:@@opencode-description-OPENCODE_PROVIDERS_REFRESH_INTERVAL_MS:How often the model catalog is refreshed.`,
  },
  OPENCODE_MCP_SERVERS_REFRESH_INTERVAL_MS: {
    title: $localize`:@@opencode-title-OPENCODE_MCP_SERVERS_REFRESH_INTERVAL_MS:MCP registry refresh`,
    description: $localize`:@@opencode-description-OPENCODE_MCP_SERVERS_REFRESH_INTERVAL_MS:How often the MCP server registry is refreshed.`,
  },
  OPENCODE_CONFIG_SYNC_INTERVAL_MS: {
    title: $localize`:@@opencode-title-OPENCODE_CONFIG_SYNC_INTERVAL_MS:Configuration sync interval`,
    description: $localize`:@@opencode-description-OPENCODE_CONFIG_SYNC_INTERVAL_MS:How often agent configurations are synced to workspaces.`,
  },
  OPENCODE_CONFIG_SYNC_BATCH_SIZE: {
    title: $localize`:@@opencode-title-OPENCODE_CONFIG_SYNC_BATCH_SIZE:Configuration sync batch size`,
    description: $localize`:@@opencode-description-OPENCODE_CONFIG_SYNC_BATCH_SIZE:Workspaces synced per run.`,
  },
  OPENCODE_LAYER_FILES_SYNC_INTERVAL_MS: {
    title: $localize`:@@opencode-title-OPENCODE_LAYER_FILES_SYNC_INTERVAL_MS:Layer file sync interval`,
    description: $localize`:@@opencode-description-OPENCODE_LAYER_FILES_SYNC_INTERVAL_MS:How often layer files are synced to workspaces.`,
  },
  OPENCODE_LAYER_FILES_SYNC_BATCH_SIZE: {
    title: $localize`:@@opencode-title-OPENCODE_LAYER_FILES_SYNC_BATCH_SIZE:Layer file sync batch size`,
    description: $localize`:@@opencode-description-OPENCODE_LAYER_FILES_SYNC_BATCH_SIZE:Workspaces synced per run.`,
  },
};
