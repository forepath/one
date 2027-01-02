import type { AlertNoticeMessage } from './alert-message.types';

/** One message to one channel, as the queue keeps it. */
export interface AlertDeliveryJobPayload {
  tenantId: string;
  deliveryId: string;
  /** Customer whose share of running requests the message needs; missing for emails. */
  shareOf?: string;
  /** How often the message had to wait for the share. */
  waits?: number;
  /** What the add-on says about its notice. Only kept with the job: a message queued again goes without it. */
  message?: AlertNoticeMessage;
}
