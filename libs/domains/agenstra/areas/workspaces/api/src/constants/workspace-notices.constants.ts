import { type AgenstraNoticeRule, type NoticeData, textOf } from '@agenstra/notifications-api';

import type { CreationIsolationEventType, IsolationEventType } from '../types/workspace-events.types';

const ISOLATION_PARAMS = [
  'clientId',
  'clientName',
  'level',
  'runtime',
  'state',
  'previousState',
  'reasonCode',
  'recommendedLevel',
];
/** Isolation level of a host: `isolation.<kind>:<clientId>`. */
const isolationKey =
  (kind: string) =>
  (data: NoticeData, clientId: string | undefined): string | null => {
    const id = clientId ?? textOf(data, 'clientId');

    return id ? `isolation.${kind}:${id}` : null;
  };
const isolationUnavailable = (kind: string): AgenstraNoticeRule => ({
  severity: 'warning',
  params: ISOLATION_PARAMS,
  audience: 'staff',
  resolveKey: isolationKey(kind),
});
/** Only worth a notice when it was unavailable before. */
const isolationAvailable = (kind: string): AgenstraNoticeRule => ({
  severity: 'success',
  params: ISOLATION_PARAMS,
  audience: 'staff',
  resolves: isolationKey(kind),
  recoveryOnly: true,
});

/** Notices in the consoles. Events that are not listed only go to webhooks. */
export const WORKSPACES_NOTICES = {
  'isolation.sandbox_unavailable': isolationUnavailable('sandbox'),
  'isolation.sandbox_available': isolationAvailable('sandbox'),
  'isolation.sandbox_kvm_unavailable': isolationUnavailable('sandbox_kvm'),
  'isolation.sandbox_kvm_available': isolationAvailable('sandbox_kvm'),
  'isolation.microvm_unavailable': isolationUnavailable('microvm'),
  'isolation.microvm_available': isolationAvailable('microvm'),
  'isolation.baseline_failed': { severity: 'danger', params: ISOLATION_PARAMS, audience: 'staff' },
  'agent.sandbox_creation_failed': {
    severity: 'danger',
    params: ['agentName', 'isolationLevel', 'runtime'],
    audience: 'workspace',
  },
} satisfies Partial<Record<CreationIsolationEventType | IsolationEventType, AgenstraNoticeRule>>;
