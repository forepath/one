import type { SettingLabel } from '@forepath/shared/frontend/util-contributor-ui';

export const OUTPUT_SETTING_LABELS: Readonly<Record<string, SettingLabel>> = {
  BILLING_DEFAULT_POSTAL_PROVIDER: {
    title: $localize`:@@output-settings-title-BILLING_DEFAULT_POSTAL_PROVIDER:Postal provider`,
    description: $localize`:@@output-settings-description-BILLING_DEFAULT_POSTAL_PROVIDER:Provider that prints and posts letters (built in: pingen).`,
  },
  BILLING_POSTAL_COVER_PAGE: {
    title: $localize`:@@output-settings-title-BILLING_POSTAL_COVER_PAGE:Cover page`,
    description: $localize`:@@output-settings-description-BILLING_POSTAL_COVER_PAGE:Adds a cover page with the address in the envelope window (needed for Decabill documents).`,
  },
  BILLING_POSTAL_ADDRESS_POSITION: {
    title: $localize`:@@output-settings-title-BILLING_POSTAL_ADDRESS_POSITION:Address window`,
    description: $localize`:@@output-settings-description-BILLING_POSTAL_ADDRESS_POSITION:Window position of the envelope: left (DIN 5008) or right (Swiss envelopes).`,
  },
  BILLING_SPOOLER_RETENTION_DAYS: {
    title: $localize`:@@output-settings-title-BILLING_SPOOLER_RETENTION_DAYS:Spooler retention (days)`,
    description: $localize`:@@output-settings-description-BILLING_SPOOLER_RETENTION_DAYS:Finished spool jobs and their files are removed after this many days.`,
  },
  SPOOLER_COORDINATOR_INTERVAL: {
    title: $localize`:@@output-settings-title-SPOOLER_COORDINATOR_INTERVAL:Spooler: interval`,
    description: $localize`:@@output-settings-description-SPOOLER_COORDINATOR_INTERVAL:How often stuck spool jobs are re-queued and old ones removed (e.g. 60000 or 1m).`,
  },
};
