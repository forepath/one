import type { AgenstraEvent } from '@agenstra/notifications-api';

import type { DeprovisionFailure } from '../types/provisioning-events.types';

export const toDeprovisionFailedEvent = ({
  clientId,
  providerType,
  serverId,
  reason,
}: DeprovisionFailure): AgenstraEvent => ({ clientId, data: { clientId, providerType, serverId, reason } });
