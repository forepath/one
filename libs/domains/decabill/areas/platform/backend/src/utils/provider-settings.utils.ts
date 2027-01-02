import type { ProviderSettingsSource } from '@decabill/platform-api';
import { addonSettingsCategory } from '@forepath/decabill/backend/util-contributor-host';
import type { SettingDeclaration } from '@forepath/settings-api';

import {
  DENIED_SETTING_KEYS,
  DENIED_SETTING_PREFIXES,
  SETTING_KEY_PATTERN,
  SETTING_TYPES,
} from '../constants/provider-settings.constants';

/** Validates provider-declared settings and maps them onto catalog definitions. */
export function buildProviderSettingDefinitions(
  sources: readonly ProviderSettingsSource[],
  knownKeys: readonly string[] = [],
  warn: (message: string) => void = () => undefined,
): SettingDeclaration[] {
  const staticKeys = new Set(knownKeys);
  const result = new Map<string, SettingDeclaration>();

  for (const source of sources) {
    for (const raw of source.settings ?? []) {
      const key = typeof raw?.key === 'string' ? raw.key.trim() : '';

      if (staticKeys.has(key)) {
        continue;
      }

      if (!SETTING_KEY_PATTERN.test(key) || isDeniedKey(key) || !SETTING_TYPES.has(raw.type)) {
        warn(`Ignoring provider setting '${key}' of ${source.group}: reserved or invalid key`);
        continue;
      }

      if (result.has(key)) {
        warn(`Ignoring duplicate provider setting '${key}' of ${source.group}`);
        continue;
      }

      result.set(key, {
        key,
        category: settingsCategory(source),
        type: raw.type,
        scope: raw.scope === 'global' ? 'global' : 'tenant',
        group: source.group.slice(0, 100),
        ...(raw.restartRequired ? { restartRequired: true } : {}),
        ...(raw.options ? { options: raw.options } : {}),
        ...(raw.min !== undefined ? { min: raw.min } : {}),
        ...(raw.max !== undefined ? { max: raw.max } : {}),
        ...(raw.defaultValue !== undefined ? { defaultValue: raw.defaultValue } : {}),
        ...(raw.maxLength !== undefined ? { maxLength: raw.maxLength } : {}),
        ...(raw.httpsOnly !== undefined ? { httpsOnly: raw.httpsOnly } : {}),
        ...(raw.pattern !== undefined ? { pattern: raw.pattern } : {}),
        ...(raw.title ? { title: raw.title.slice(0, 200) } : {}),
        ...(raw.description ? { description: raw.description.slice(0, 1000) } : {}),
      });
    }
  }

  return [...result.values()];
}

function settingsCategory(source: ProviderSettingsSource): string {
  return source.kind === 'addon' ? addonSettingsCategory(source.moduleKey ?? source.group) : `providers_${source.kind}`;
}

function isDeniedKey(key: string): boolean {
  return DENIED_SETTING_KEYS.has(key) || DENIED_SETTING_PREFIXES.some((prefix) => key.startsWith(prefix));
}
