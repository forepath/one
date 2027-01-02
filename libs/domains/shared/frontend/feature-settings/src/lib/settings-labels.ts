import { InjectionToken } from '@angular/core';
import type { SettingLabel } from '@forepath/shared/frontend/util-contributor-ui';

export type { SettingLabel };

export interface SettingsCategoryLabel {
  label: string;
  /** Sidebar section the category is grouped under. */
  section?: string;
  icon?: string;
  /** Hides the group sub-headings inside the category (e.g. one add-on module per category). */
  hideGroupHeadings?: boolean;
}

/**
 * Localized labels of one backend's settings catalog, provided by the consuming application.
 * Settings without a label fall back to their environment variable name.
 */
export interface SettingsAdminLabels {
  categories: Record<string, SettingsCategoryLabel>;
  settings: Record<string, SettingLabel>;
  /**
   * Label of a category the backend registers at runtime (not in `categories`, e.g. one category per add-on module),
   * given the category's settings. Without a result the category id is shown.
   */
  categoryFallback?: (id: string, settings: readonly { group?: string | null }[]) => SettingsCategoryLabel | undefined;
}

export const SETTINGS_ADMIN_LABELS = new InjectionToken<SettingsAdminLabels>('SettingsAdminLabels');
