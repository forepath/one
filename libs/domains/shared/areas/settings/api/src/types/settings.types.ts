/**
 * Decides how a value is checked and entered:
 * - `secret`: is never sent back
 * - `text`: may have several lines
 * - `duration`: such as `60000`, `30s` or `1d`
 * - `list`: separated by commas
 * - `image`: data URI of a PNG, JPEG, WebP or SVG image
 * - `color`: `#rrggbb`
 */
export type SettingValueType =
  | 'string'
  | 'text'
  | 'secret'
  | 'boolean'
  | 'integer'
  | 'number'
  | 'enum'
  | 'url'
  | 'email'
  | 'cron'
  | 'timezone'
  | 'duration'
  | 'list'
  | 'image'
  | 'color';

/** `tenant`: every tenant can have its own value. `global`: one value for the whole installation. */
export type SettingScope = 'global' | 'tenant';

/** What somebody looks at or changes: the value for everybody, or that of one tenant. */
export type SettingsLevel = 'global' | 'tenant';

/** Where a value comes from. The first of them that has one wins. */
export type SettingValueSource = 'tenant' | 'global' | 'environment' | 'default';

interface SettingDescription {
  /** Name of the environment variable. */
  key: string;
  category: string;
  /** Heading inside the category. */
  group?: string;
  /** Only shown if the console has no text for the setting. */
  title?: string;
  description?: string;
  type: SettingValueType;
  scope: SettingScope;
  options?: readonly string[];
  min?: number;
  max?: number;
  defaultValue?: string;
  maxLength?: number;
}

/** A setting that is added after the start. */
export interface SettingDeclaration extends SettingDescription {
  restartRequired?: boolean;
  httpsOnly?: boolean;
  pattern?: string;
}

export interface SettingOverride {
  /** A tenant, or the key for the whole installation. */
  scopeKey: string;
  settingKey: string;
  value: string;
}

export interface SettingStateView extends SettingDescription {
  sensitive: boolean;
  restartRequired: boolean;
  /** Value of this level. Always `null` for secrets. */
  value: string | null;
  hasOverride: boolean;
  /** What applies without a value of this level. */
  inheritedValue: string | null;
  hasInheritedValue: boolean;
  inheritedSource: Exclude<SettingValueSource, 'tenant'>;
  effectiveSource: SettingValueSource;
  /** Changes with the value of this level, see `NO_OVERRIDE_VERSION`. */
  version: string;
}

export interface SettingsOverviewResponse {
  level: SettingsLevel;
  /** `null` at the level of all tenants. */
  tenantId: string | null;
  /** Tenant of whoever asks, `null` in products without tenants. */
  homeTenantId: string | null;
  canManageGlobal: boolean;
  viewableTenants: string[];
  /** In the order in which they are shown. */
  categories: string[];
  settings: SettingStateView[];
}
