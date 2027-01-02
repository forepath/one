import type { SettingLabel } from '@forepath/shared/frontend/util-contributor-ui';

export const SEARCH_SETTING_LABELS: Readonly<Record<string, SettingLabel>> = {
  SEARCH_REINDEX_INTERVAL: {
    title: $localize`:@@search-setting-title-SEARCH_REINDEX_INTERVAL:Search reindex interval`,
    description: $localize`:@@search-setting-description-SEARCH_REINDEX_INTERVAL:Interval of the periodic search index rebuild (e.g. 15m).`,
  },
};
