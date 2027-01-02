import type { AgenstraEvent } from '@agenstra/notifications-api';
import type { EgressPolicyNotice } from '@forepath/agenstra/backend/util-contributor-host';

import type { EgressDecision, EgressGuardFailure } from './egress-events.types';

export const toEgressDecisionEvent = (clientId: string, decision: EgressDecision): AgenstraEvent => ({
  clientId,
  data: { ...decision },
});

export const toEgressGuardFailedEvent = (clientId: string, failure: EgressGuardFailure): AgenstraEvent => ({
  clientId,
  data: { ...failure },
});

export const toEgressPolicyEvent = (clientId: string, notice: EgressPolicyNotice): AgenstraEvent => ({
  clientId,
  data: { ...notice },
});
