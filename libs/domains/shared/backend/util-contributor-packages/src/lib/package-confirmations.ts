import {
  getEnvironmentSettingValue,
  GLOBAL_SETTINGS_SCOPE,
  resolveSettingSource,
  resolveSettingValue,
  type SettingDefinition,
  type SettingsOverridesStore,
} from '@forepath/shared/backend/util-settings-overrides';

const readList = (value: string | undefined): string[] =>
  (value ?? '')
    .split(',')
    .map((checksum) => checksum.trim().toLowerCase())
    .filter(Boolean);

/** Variable with the packages of an application, for example `DECABILL_CONTRIBUTORS`. */
export const packageListName = (application: string): string => `${application}_CONTRIBUTORS`;

const confirmationsName = (application: string): string => `${packageListName(application)}_CONFIRMED`;

/**
 * Where the confirmations are stored. It is only needed to read them before the start. It must not be part of the
 * settings page: a confirmation shows the warning first.
 */
export function confirmationsSetting(application: string): SettingDefinition {
  return { key: confirmationsName(application), category: 'contributors', type: 'text', scope: 'global' };
}

/** Checksums from the configuration and from the console, as they were loaded before the start. */
export function readConfirmations(application: string): ReadonlySet<string> {
  const key = confirmationsName(application);
  const stored = resolveSettingSource(key, '') === 'global' ? resolveSettingValue(key, '') : undefined;

  return new Set([...readList(getEnvironmentSettingValue(key)), ...readList(stored)]);
}

/** Confirmations that administrators give in the console. */
export class PackageConfirmations {
  private readonly key: string;

  constructor(
    private readonly store: SettingsOverridesStore,
    application: string,
  ) {
    this.key = confirmationsName(application);
  }

  async list(): Promise<ReadonlySet<string>> {
    return new Set([...readList(getEnvironmentSettingValue(this.key)), ...(await this.listStored())]);
  }

  /** From the next start on, the package with exactly these files is loaded. */
  async add(checksum: string, userId?: string): Promise<void> {
    const value = [...new Set([...(await this.listStored()), checksum])].join(',');

    await this.store.upsert({ scopeKey: GLOBAL_SETTINGS_SCOPE, settingKey: this.key, value }, userId);
  }

  private async listStored(): Promise<string[]> {
    const stored = (await this.store.listAll()).find(
      ({ scopeKey, settingKey }) => scopeKey === GLOBAL_SETTINGS_SCOPE && settingKey === this.key,
    );

    return readList(stored?.value);
  }
}
