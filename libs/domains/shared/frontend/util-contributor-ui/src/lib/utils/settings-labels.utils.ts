import type { SettingCategoryLabel, SettingLabel } from '../types/setting-label.types';
import type { SettingsLabels } from '../types/settings-labels.types';

interface LabelledUi {
  labels?: {
    settings?: Readonly<Record<string, SettingLabel>>;
    settingCategories?: Readonly<Record<string, SettingCategoryLabel>>;
  };
}

/** Words of the application together with those of its areas and contributors. The application wins. */
export function mergeSettingsLabels(labels: SettingsLabels, uis: readonly LabelledUi[]): SettingsLabels {
  return {
    ...labels,
    categories: Object.assign({}, ...uis.map((ui) => ui.labels?.settingCategories), labels.categories),
    settings: Object.assign({}, ...uis.map((ui) => ui.labels?.settings), labels.settings),
  };
}
