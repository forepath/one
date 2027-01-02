import type { SettingLabel } from '@forepath/shared/frontend/util-contributor-ui';

/** Localized labels of the Antivirus settings (declared by the backend add-on module). */
export const ANTIVIRUS_SETTING_LABELS: Record<string, SettingLabel> = {
  BILLING_ANTIVIRUS_COLLECT_INTERVAL: {
    title: $localize`:@@antivirus-setting-title-BILLING_ANTIVIRUS_COLLECT_INTERVAL:Antivirus status interval (ms)`,
    description: $localize`:@@antivirus-setting-description-BILLING_ANTIVIRUS_COLLECT_INTERVAL:How often signature status and scan results are collected from the servers.`,
  },
  BILLING_ANTIVIRUS_COLLECT_CONCURRENCY: {
    title: $localize`:@@antivirus-setting-title-BILLING_ANTIVIRUS_COLLECT_CONCURRENCY:Antivirus status concurrency`,
    description: $localize`:@@antivirus-setting-description-BILLING_ANTIVIRUS_COLLECT_CONCURRENCY:Parallel status requests.`,
  },
  BILLING_ANTIVIRUS_SCAN_RETENTION_DAYS: {
    title: $localize`:@@antivirus-setting-title-BILLING_ANTIVIRUS_SCAN_RETENTION_DAYS:Scan history: retention (days)`,
    description: $localize`:@@antivirus-setting-description-BILLING_ANTIVIRUS_SCAN_RETENTION_DAYS:Scans (with their findings) older than this are deleted, on the servers as well.`,
  },
  BILLING_ANTIVIRUS_DATABASE_MIRROR: {
    title: $localize`:@@antivirus-setting-title-BILLING_ANTIVIRUS_DATABASE_MIRROR:Signature mirror (optional)`,
    description: $localize`:@@antivirus-setting-description-BILLING_ANTIVIRUS_DATABASE_MIRROR:HTTPS URL of a private ClamAV database mirror. Empty: the official ClamAV mirror. Applies to new installs.`,
  },
};
