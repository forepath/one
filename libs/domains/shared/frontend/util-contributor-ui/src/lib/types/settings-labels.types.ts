import type { SettingCategoryLabel, SettingLabel } from './setting-label.types';

export interface SettingsCategoryLabel extends SettingCategoryLabel {
  /** For categories whose settings all belong to the same group. */
  hideGroupHeadings?: boolean;
}

/** A setting without a label shows the name of its environment variable. */
export interface SettingsLabels {
  categories: Record<string, SettingsCategoryLabel>;
  settings: Record<string, SettingLabel>;
  /** Label of a category that the server only knows after its start, such as one per add-on. */
  categoryFallback?: (id: string, settings: readonly { group?: string | null }[]) => SettingsCategoryLabel | undefined;
}
