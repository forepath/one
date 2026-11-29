export type WorkspaceConfigurationSettingKey =
  | 'gitRepositorySetupMode'
  | 'gitRepositoryUrl'
  | 'gitUsername'
  | 'gitToken'
  | 'gitPassword'
  | 'gitPrivateKey'
  | 'agentDefaultImage'
  | 'autoEnrichEnabledGlobal'
  | 'autoEnrichVectorMaxCosineDistance';

export type WorkspaceConfigurationValueSource = 'override' | 'default_env' | 'unset';

export interface WorkspaceConfigurationSettingResponseDto {
  settingKey: WorkspaceConfigurationSettingKey;
  envVarName: string;
  /** Omitted for secret settings (credentials). */
  value?: string;
  /** The value is a credential and never returned by the API. */
  isSecret?: boolean;
  /** Whether a value is in effect (override or environment), also for secrets. */
  hasValue?: boolean;
  source: WorkspaceConfigurationValueSource;
  hasOverride: boolean;
}

export interface UpsertWorkspaceConfigurationOverrideDto {
  value: string;
}
