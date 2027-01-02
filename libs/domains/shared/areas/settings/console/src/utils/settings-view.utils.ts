import type { SettingsOverviewResponse, SettingStateView } from '@forepath/settings-api';
import type { SettingsLabels } from '@forepath/shared/frontend/util-contributor-ui';

import { GLOBAL_LEVEL_ID } from '../constants/settings.constants';
import type { SettingsCategoryView, SettingsGroupView, SettingsLevelOption } from '../types/settings-view.types';

/** Settings without a group come first. */
function toGroups(settings: readonly SettingStateView[], hasHeadings: boolean): SettingsGroupView[] {
  const groups = [...new Set(['', ...settings.map(({ group }) => group ?? '')])];

  return groups
    .map((group) => ({
      heading: (hasHeadings && group) || null,
      settings: settings.filter((setting) => (setting.group ?? '') === group),
    }))
    .filter((group) => group.settings.length > 0);
}

/** Categories in the order of the server, only those with a setting that fits the search. */
export function toCategories(
  overview: SettingsOverviewResponse | null,
  labels: SettingsLabels,
  search: string,
): SettingsCategoryView[] {
  const term = search.trim().toLowerCase();
  const isMatch = (setting: SettingStateView): boolean => {
    const label = labels.settings[setting.key];

    return [setting.key, label?.title ?? setting.title, label?.description ?? setting.description, setting.group].some(
      (text) => text?.toLowerCase().includes(term),
    );
  };

  return (overview?.categories ?? [])
    .map((id) => {
      const settings = overview?.settings.filter(({ category }) => category === id) ?? [];
      const label = labels.categories[id] ?? labels.categoryFallback?.(id, settings);
      const matches = settings.filter((setting) => !term || isMatch(setting));

      return {
        id,
        label: label?.label ?? id,
        section: label?.section ?? null,
        icon: label?.icon ?? null,
        groups: toGroups(matches, !label?.hideGroupHeadings),
        count: matches.length,
      };
    })
    .filter(({ count }) => count > 0);
}

export function toLevelId({ level, tenantId }: SettingsOverviewResponse): string {
  return level === 'global' ? GLOBAL_LEVEL_ID : (tenantId ?? '');
}

/** What the person can choose from. Empty if there is no choice. */
export function toLevelOptions(overview: SettingsOverviewResponse): SettingsLevelOption[] {
  if (!overview.homeTenantId) return [];

  const everybody: SettingsLevelOption = {
    id: GLOBAL_LEVEL_ID,
    target: { level: 'global' },
    label: $localize`:@@featureSettings-levelAllTenants:All tenants`,
    description: $localize`:@@featureSettings-levelAllTenantsDescription:Applies to every tenant without its own value`,
  };
  const tenants = overview.viewableTenants.map(
    (tenantId): SettingsLevelOption => ({
      id: tenantId,
      target: { level: 'tenant', tenantId },
      label: tenantId,
      description:
        tenantId === overview.homeTenantId
          ? $localize`:@@featureSettings-levelOwnTenant:Your tenant`
          : $localize`:@@featureSettings-levelTenant:Tenant`,
    }),
  );
  const options = overview.canManageGlobal ? [everybody, ...tenants] : tenants;

  return options.length > 1 ? options : [];
}
