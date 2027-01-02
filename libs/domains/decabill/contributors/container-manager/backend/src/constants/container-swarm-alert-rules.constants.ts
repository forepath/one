import type { DeclaredAlertRule } from '@forepath/decabill/backend/util-contributor-host';

import {
  SWARM_NOTICE_VOLUME_MISSING,
  SWARM_NOTICE_VOLUME_OUTDATED,
  SWARM_NOTICE_VOLUME_WAITING,
} from './container-swarm-volumes.constants';
import {
  SWARM_NOTICE_MAJORITY,
  SWARM_NOTICE_NODE,
  SWARM_NOTICE_STACK,
  SWARM_NOTICE_UNREACHABLE,
} from './container-swarm.constants';

/** Rules that the Alerts add-on offers, in the order in which people see them. */
export const CONTAINER_SWARM_ALERT_RULES: readonly DeclaredAlertRule[] = [
  {
    key: 'swarm-unreachable',
    name: { en: 'Swarm cannot be managed', de: 'Swarm nicht verwaltbar' },
    severity: 'danger',
    condition: { type: 'notice', code: SWARM_NOTICE_UNREACHABLE },
  },
  {
    key: 'swarm-node-problem',
    name: { en: 'Server has a problem in the swarm', de: 'Server hat ein Problem im Swarm' },
    severity: 'warning',
    condition: { type: 'notice', code: SWARM_NOTICE_NODE },
  },
  {
    key: 'swarm-stack-failed',
    name: { en: 'Stack could not be deployed', de: 'Stack konnte nicht bereitgestellt werden' },
    severity: 'warning',
    condition: { type: 'notice', code: SWARM_NOTICE_STACK },
  },
  {
    key: 'swarm-last-manager',
    name: { en: 'Last manager of the swarm was cancelled', de: 'Letzter Manager des Swarms gekündigt' },
    severity: 'warning',
    condition: { type: 'notice', code: SWARM_NOTICE_MAJORITY },
  },
  {
    key: 'swarm-volume-waiting',
    name: {
      en: 'Service waits for the server with its data',
      de: 'Dienst wartet auf den Server mit seinen Daten',
    },
    severity: 'warning',
    condition: { type: 'notice', code: SWARM_NOTICE_VOLUME_WAITING },
  },
  {
    key: 'swarm-volume-missing',
    name: { en: 'Data of a swarm service is missing', de: 'Daten eines Swarm-Dienstes fehlen' },
    severity: 'danger',
    condition: { type: 'notice', code: SWARM_NOTICE_VOLUME_MISSING },
  },
  {
    key: 'swarm-volume-outdated',
    name: { en: 'Data of a swarm service is outdated', de: 'Daten eines Swarm-Dienstes sind veraltet' },
    severity: 'danger',
    condition: { type: 'notice', code: SWARM_NOTICE_VOLUME_OUTDATED },
  },
];
