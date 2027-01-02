import type { DeclaredAlertRule } from '@forepath/decabill/backend/util-contributor-host';

import { INTERCONNECT_NOTICE_JOIN_FAILED, INTERCONNECT_NOTICE_LINK_DOWN } from './interconnect-notices.constants';

/** Predefined rules for services with the Alerts add-on. They follow the notices of the add-on. */
export const INTERCONNECT_ALERT_RULES: readonly DeclaredAlertRule[] = [
  {
    key: 'link-down',
    name: { en: 'Interconnect link down', de: 'Interconnect-Verbindung unterbrochen' },
    severity: 'warning',
    condition: { type: 'notice', code: INTERCONNECT_NOTICE_LINK_DOWN },
  },
  {
    key: 'join-failed',
    name: { en: 'Interconnect setup failed', de: 'Interconnect-Einrichtung fehlgeschlagen' },
    severity: 'warning',
    condition: { type: 'notice', code: INTERCONNECT_NOTICE_JOIN_FAILED },
    enabledByDefault: false,
  },
];
