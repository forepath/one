import type { SettingLabel } from '@forepath/shared/frontend/util-contributor-ui';

export const FILES_SETTING_LABELS: Readonly<Record<string, SettingLabel>> = {
  STORED_FILES_BACKFILL_INTERVAL: {
    title: $localize`:@@files-setting-title-STORED_FILES_BACKFILL_INTERVAL:Stored file backfill: interval`,
    description: $localize`:@@files-setting-description-STORED_FILES_BACKFILL_INTERVAL:How often the coordinator runs (e.g. 60000 or 1m).`,
  },
};
