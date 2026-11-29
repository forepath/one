export const WORKSPACE_CONFIGURATION_SETTINGS = [
  { settingKey: 'gitRepositorySetupMode', envVarName: 'GIT_REPOSITORY_SETUP_MODE' },
  { settingKey: 'gitRepositoryUrl', envVarName: 'GIT_REPOSITORY_URL' },
  { settingKey: 'gitUsername', envVarName: 'GIT_USERNAME' },
  { settingKey: 'gitToken', envVarName: 'GIT_TOKEN', secret: true },
  { settingKey: 'gitPassword', envVarName: 'GIT_PASSWORD', secret: true },
  { settingKey: 'gitPrivateKey', envVarName: 'GIT_PRIVATE_KEY', secret: true },
  { settingKey: 'agentDefaultImage', envVarName: 'AGENT_DEFAULT_IMAGE' },
  { settingKey: 'autoEnrichEnabledGlobal', envVarName: 'AUTO_ENRICH_ENABLED_GLOBAL' },
  {
    settingKey: 'autoEnrichVectorMaxCosineDistance',
    envVarName: 'AUTO_ENRICH_VECTOR_MAX_COSINE_DISTANCE',
  },
] as const;

export type WorkspaceConfigurationSetting = (typeof WORKSPACE_CONFIGURATION_SETTINGS)[number];
export type WorkspaceConfigurationSettingKey = WorkspaceConfigurationSetting['settingKey'];

export const WORKSPACE_CONFIGURATION_ENV_BY_SETTING: Readonly<Record<WorkspaceConfigurationSettingKey, string>> =
  Object.freeze(
    WORKSPACE_CONFIGURATION_SETTINGS.reduce<Record<string, string>>((acc, entry) => {
      acc[entry.settingKey] = entry.envVarName;

      return acc;
    }, {}) as Record<WorkspaceConfigurationSettingKey, string>,
  );

/** Credentials: their values are write-only in the API (responses only say whether one is set). */
export function isWorkspaceConfigurationSecret(settingKey: WorkspaceConfigurationSettingKey): boolean {
  return WORKSPACE_CONFIGURATION_SETTINGS.some((entry) => entry.settingKey === settingKey && 'secret' in entry);
}

export function isWorkspaceConfigurationSettingKey(value: string): value is WorkspaceConfigurationSettingKey {
  return value in WORKSPACE_CONFIGURATION_ENV_BY_SETTING;
}
