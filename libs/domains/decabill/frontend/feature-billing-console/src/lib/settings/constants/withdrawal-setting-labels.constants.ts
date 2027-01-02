import type { SettingLabel } from '@forepath/shared/frontend/util-contributor-ui';

export const WITHDRAWAL_SETTING_LABELS: Readonly<Record<string, SettingLabel>> = {
  BILLING_STATUTORY_WITHDRAWAL_PERIOD_DAYS: {
    title: $localize`:@@featureBillingSettings-title-BILLING_STATUTORY_WITHDRAWAL_PERIOD_DAYS:Withdrawal period (days)`,
    description: $localize`:@@featureBillingSettings-description-BILLING_STATUTORY_WITHDRAWAL_PERIOD_DAYS:Days after provisioning during which statutory withdrawal is allowed.`,
  },
  PUBLIC_WITHDRAWAL_CONFIRMATION_TTL_HOURS: {
    title: $localize`:@@featureBillingSettings-title-PUBLIC_WITHDRAWAL_CONFIRMATION_TTL_HOURS:Withdrawal code lifetime (hours)`,
    description: $localize`:@@featureBillingSettings-description-PUBLIC_WITHDRAWAL_CONFIRMATION_TTL_HOURS:Hours until a public withdrawal confirmation code expires.`,
  },
  WITHDRAWAL_SCHEDULER_INTERVAL: {
    title: $localize`:@@featureBillingSettings-title-WITHDRAWAL_SCHEDULER_INTERVAL:Withdrawal teardown: interval`,
    description: $localize`:@@featureBillingSettings-description-WITHDRAWAL_SCHEDULER_INTERVAL:How often the coordinator runs (e.g. 60000 or 1m).`,
  },
  WITHDRAWAL_SCHEDULER_BATCH_SIZE: {
    title: $localize`:@@featureBillingSettings-title-WITHDRAWAL_SCHEDULER_BATCH_SIZE:Withdrawal teardown: batch size`,
    description: $localize`:@@featureBillingSettings-description-WITHDRAWAL_SCHEDULER_BATCH_SIZE:Items processed per run.`,
  },
};
