import type { DeclaredAlertRule } from '@forepath/decabill/backend/util-contributor-host';

import { alertAbove } from '../utils/alert-default-rules.utils';

/** Rules every service with the add-on starts with. */
export const ALERT_DEFAULT_RULES: readonly DeclaredAlertRule[] = [
  {
    key: 'cpu-high',
    name: { en: 'High CPU usage', de: 'Hohe CPU-Auslastung' },
    severity: 'warning',
    condition: alertAbove('cpu_percent', 90, 80),
  },
  {
    key: 'memory-high',
    name: { en: 'High memory usage', de: 'Hohe Speicherauslastung' },
    severity: 'warning',
    condition: alertAbove('memory_percent', 90, 85),
  },
  {
    key: 'disk-high',
    name: { en: 'Disk almost full', de: 'Festplatte fast voll' },
    severity: 'warning',
    condition: alertAbove('disk_percent', 85, 80, { aggregation: 'last', forMinutes: 0 }),
  },
  {
    key: 'disk-critical',
    name: { en: 'Disk full', de: 'Festplatte voll' },
    severity: 'danger',
    condition: alertAbove('disk_percent', 95, 92, { aggregation: 'last', forMinutes: 0 }),
  },
];
