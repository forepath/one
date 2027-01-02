import type { DeclaredAlertRule } from '@forepath/decabill/backend/util-contributor-host';

/** They follow the notices of the add-on and are checked on services with the Alerts add-on. */
export const ANTIVIRUS_ALERT_RULES: readonly DeclaredAlertRule[] = [
  {
    key: 'daemon-inactive',
    name: { en: 'Virus scanner not running', de: 'Virenscanner läuft nicht' },
    severity: 'danger',
    condition: { type: 'notice', code: 'antivirus.daemon_inactive' },
  },
  {
    key: 'signatures-outdated',
    name: { en: 'Virus signatures outdated', de: 'Virensignaturen veraltet' },
    severity: 'warning',
    condition: { type: 'notice', code: 'antivirus.signatures_outdated' },
  },
];
