import type { DeclaredAlertRule } from '@forepath/decabill/backend/util-contributor-host';

import {
  NETWORK_IPS_CHART_BLOCKED,
  NETWORK_IPS_CHART_EVENTS,
  NETWORK_NOTICE_IPS_INACTIVE,
  NETWORK_NOTICE_PRESET_FAILED,
} from './network-ips.constants';
import { NETWORK_MANAGER_MODULE_KEY } from './network-manager.constants';

/** Predefined rules for services with the Alerts add-on. The IDS / IPS charts have no data while IDS / IPS is off. */
export const NETWORK_MANAGER_ALERT_RULES: readonly DeclaredAlertRule[] = [
  {
    key: 'ips-inactive',
    name: { en: 'IDS / IPS not running', de: 'IDS / IPS läuft nicht' },
    description: {
      en: 'IDS / IPS is switched on, but does not run on the server.',
      de: 'IDS / IPS ist eingeschaltet, läuft aber auf dem Server nicht.',
    },
    severity: 'danger',
    condition: { type: 'notice', code: NETWORK_NOTICE_IPS_INACTIVE },
  },
  {
    key: 'ips-many-blocks',
    name: { en: 'Many new blocked addresses', de: 'Viele neu gesperrte Adressen' },
    description: {
      en: 'More than 50 addresses were blocked between two measurements.',
      de: 'Zwischen zwei Messungen wurden mehr als 50 Adressen gesperrt.',
    },
    severity: 'warning',
    condition: {
      type: 'metric',
      dataset: {
        kind: 'chart',
        sourceKey: NETWORK_MANAGER_MODULE_KEY,
        chartKey: NETWORK_IPS_CHART_EVENTS,
        seriesKey: 'blocks',
      },
      aggregation: 'max',
      windowMinutes: 60,
      comparator: 'gt',
      threshold: 50,
      forMinutes: 0,
      noData: 'ignore',
    },
  },
  {
    key: 'ips-blocked-addresses',
    name: { en: 'Very many blocked addresses', de: 'Sehr viele gesperrte Adressen' },
    description: {
      en: 'More than 1000 addresses are blocked at the same time.',
      de: 'Mehr als 1000 Adressen sind gleichzeitig gesperrt.',
    },
    severity: 'warning',
    condition: {
      type: 'metric',
      dataset: {
        kind: 'chart',
        sourceKey: NETWORK_MANAGER_MODULE_KEY,
        chartKey: NETWORK_IPS_CHART_BLOCKED,
        seriesKey: 'current',
      },
      aggregation: 'last',
      windowMinutes: 60,
      comparator: 'gt',
      threshold: 1000,
      forMinutes: 0,
      recoveryThreshold: 800,
      noData: 'ignore',
    },
    enabledByDefault: false,
  },
  {
    key: 'preset-failed',
    name: { en: 'Network preset not applied', de: 'Netzwerkvorlage nicht angewendet' },
    description: {
      en: 'The rollout of a firewall or IDS / IPS preset failed on this service.',
      de: 'Die Verteilung einer Firewall- oder IDS-/IPS-Vorlage ist auf diesem Service fehlgeschlagen.',
    },
    severity: 'warning',
    condition: { type: 'notice', code: NETWORK_NOTICE_PRESET_FAILED },
  },
];
