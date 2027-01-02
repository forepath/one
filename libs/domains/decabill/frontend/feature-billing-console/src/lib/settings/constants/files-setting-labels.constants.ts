import type { SettingLabel } from '@forepath/shared/frontend/util-contributor-ui';

export const FILES_SETTING_LABELS: Readonly<Record<string, SettingLabel>> = {
  BILLING_SKIP_FILE_CACHE: {
    title: $localize`:@@featureBillingSettings-title-BILLING_SKIP_FILE_CACHE:Skip file cache`,
    description: $localize`:@@featureBillingSettings-description-BILLING_SKIP_FILE_CACHE:Regenerates PDFs instead of using stored files.`,
  },
};
