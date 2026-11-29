import { WorkspaceConfigurationSettingKey } from '../constants/workspace-configuration-settings';

export type WorkspaceConfigurationValueSource = 'override' | 'default_env' | 'unset';

export class WorkspaceConfigurationSettingResponseDto {
  settingKey!: WorkspaceConfigurationSettingKey;
  envVarName!: string;
  /** Omitted for secret settings (credentials), see `isSecret` / `hasValue`. */
  value?: string;
  /** The value is a credential and never returned. */
  isSecret!: boolean;
  /** Whether a value is in effect (override or environment), also for secrets. */
  hasValue!: boolean;
  source!: WorkspaceConfigurationValueSource;
  hasOverride!: boolean;
}
