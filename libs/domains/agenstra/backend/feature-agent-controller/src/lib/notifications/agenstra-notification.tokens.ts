import type {
  InAppNotices,
  InAppNotificationRecipientResolver,
  InAppViewers,
} from '@forepath/notification-delivery-api';
import { areaToken } from '@forepath/shared/shared/util-contributor-contract';

/** What the agent controller tells the area `notification-delivery`. */
export const AGENSTRA_NOTICES = areaToken<InAppNotices>('agent-controller', 'notices');
export const AGENSTRA_NOTICE_RECIPIENTS = areaToken<InAppNotificationRecipientResolver>(
  'agent-controller',
  'recipients',
);
export const AGENSTRA_NOTICE_VIEWERS = areaToken<InAppViewers>('agent-controller', 'viewers');
