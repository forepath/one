import type { AgenstraNoticeRule } from '@agenstra/notifications-api';

import type { ProvisioningEventType } from '../types/provisioning-events.types';

/** Notices in the consoles. Events that are not listed only go to webhooks. */
export const PROVISIONING_NOTICES = {
  'client.deprovision_failed': {
    severity: 'danger',
    params: ['clientId', 'providerType', 'serverId', 'reason'],
    audience: 'staff',
  },
} satisfies Partial<Record<ProvisioningEventType, AgenstraNoticeRule>>;
