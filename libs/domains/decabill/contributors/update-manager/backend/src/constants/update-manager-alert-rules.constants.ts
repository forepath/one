import type { DeclaredAlertRule } from '@forepath/decabill/backend/util-contributor-host';

/** They follow the notices of the add-on and are checked on services with the Alerts add-on. */
export const UPDATE_MANAGER_ALERT_RULES: readonly DeclaredAlertRule[] = [
  {
    key: 'reboot-required',
    name: { en: 'Reboot required', de: 'Neustart erforderlich' },
    severity: 'warning',
    condition: { type: 'notice', code: 'update_manager.reboot_required' },
  },
  {
    key: 'security-updates-pending',
    name: { en: 'Security updates pending', de: 'Sicherheitsupdates ausstehend' },
    severity: 'warning',
    condition: { type: 'notice', code: 'update_manager.security_updates_pending' },
    enabledByDefault: false,
  },
];
