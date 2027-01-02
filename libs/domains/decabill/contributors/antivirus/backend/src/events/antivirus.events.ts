import { event, eventKey } from '@forepath/shared/backend/util-contributors';

import { ANTIVIRUS_THREAT_EMAIL } from '../constants/antivirus-emails.constants';
import { AntivirusScanPayload, AntivirusThreatPayload } from '../dto/antivirus-events.dto';

/** The add-on ends this problem itself, once no open findings are left on the server. */
export const antivirusThreatKey = eventKey('antivirus_threat', 'itemId');

const SCAN = { payload: AntivirusScanPayload, scope: 'antivirus:read', webhook: true } as const;
const SCAN_PARAMS = ['subscriptionId', 'itemId', 'scanId', 'kind'] as const;

export const ANTIVIRUS_EVENTS = [
  event('antivirus_scan.completed', {
    ...SCAN,
    // Findings are reported by `antivirus_threat.detected` right after
    notice: { audience: 'customer', severity: 'success', params: [...SCAN_PARAMS, 'scannedFiles', 'infectedFiles'] },
  }),
  event('antivirus_scan.failed', {
    ...SCAN,
    notice: { audience: 'customer', severity: 'warning', params: SCAN_PARAMS },
  }),
  event('antivirus_threat.detected', {
    payload: AntivirusThreatPayload,
    scope: 'antivirus:read',
    webhook: true,
    notice: {
      audience: 'customer',
      severity: 'danger',
      params: [...SCAN_PARAMS, 'infectedFiles'],
      resolveKey: antivirusThreatKey,
    },
    email: ANTIVIRUS_THREAT_EMAIL,
  }),
];
