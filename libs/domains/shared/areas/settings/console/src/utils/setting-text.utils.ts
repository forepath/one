import type { SettingStateView, SettingValueSource } from '@forepath/settings-api';
import type { SettingLabel } from '@forepath/shared/frontend/util-contributor-ui';

export function toSourceText(source: SettingValueSource): string {
  switch (source) {
    case 'tenant':
      return $localize`:@@featureSettings-sourceTenant:Tenant`;
    case 'global':
      return $localize`:@@featureSettings-sourceGlobal:All tenants`;
    case 'environment':
      return $localize`:@@featureSettings-sourceEnvironment:Environment`;
    default:
      return $localize`:@@featureSettings-sourceDefault:Default`;
  }
}

/** What applies without a value of this level. Secrets and the values of other levels are never shown. */
export function toInheritedText(setting: SettingStateView): string {
  const source = toSourceText(setting.inheritedSource);

  if (setting.sensitive || (setting.inheritedValue === null && setting.hasInheritedValue)) {
    return setting.hasInheritedValue
      ? $localize`:@@featureSettings-inheritedSecretConfigured:Default (${source}:source:): configured`
      : $localize`:@@featureSettings-inheritedSecretUnset:Default (${source}:source:): not set`;
  }

  if (setting.type === 'image') {
    return setting.hasInheritedValue
      ? $localize`:@@featureSettings-inheritedImageConfigured:Default (${source}:source:): image set`
      : $localize`:@@featureSettings-inheritedImageUnset:Default: no image`;
  }

  if (setting.inheritedValue) {
    return $localize`:@@featureSettings-inheritedValue:Default (${source}:source:): ${setting.inheritedValue}:value:`;
  }

  return setting.defaultValue === undefined
    ? $localize`:@@featureSettings-inheritedUnset:Default: not set`
    : $localize`:@@featureSettings-inheritedBuiltIn:Default: ${setting.defaultValue}:value:`;
}

export function toOptionText(option: string, label?: SettingLabel): string {
  return option ? (label?.optionLabel?.(option) ?? option) : $localize`:@@featureSettings-optionNone:(none)`;
}

/** A value of the setting in words. `null` is the one that applies without an own value. */
export function toValueText(setting: SettingStateView, value: string | null, label?: SettingLabel): string {
  if (setting.sensitive && (value !== null || setting.hasOverride)) {
    return $localize`:@@settings-value-secret:A secret that is not shown`;
  }

  if (value === null) return toInheritedText(setting);

  switch (value && setting.type) {
    case 'image':
      return $localize`:@@settings-value-image:Image`;
    case 'boolean':
      return value === 'true'
        ? $localize`:@@featureSettings-optionTrue:Enabled`
        : $localize`:@@featureSettings-optionFalse:Disabled`;
    default:
      return toOptionText(value, label);
  }
}
