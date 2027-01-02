import { WebhookAuthType, WebhookHttpMethod } from '@forepath/notification-delivery-api';

export class WebhookEndpointResponseDto {
  id!: string;
  /** Send it back in the header `X-Entry-Version` when saving. */
  version!: string;
  scopeKey!: string;
  clientId?: string | null;
  name!: string;
  url!: string;
  httpMethod!: WebhookHttpMethod;
  subscribedEvents!: string[];
  enabled!: boolean;
  authType!: WebhookAuthType;
  authHeaderName?: string | null;
  hasAuthValue!: boolean;
  consecutiveFailures!: number;
  disabledReason?: string | null;
  deliveryLogRetentionDays?: number | null;
  deliveryLogMaxEntries?: number | null;
  createdAt!: Date;
  updatedAt!: Date;
  /** Only returned once: on create and on signing-secret rotation. */
  signingSecret?: string;
  /** While set (and in the future), deliveries are also signed with the previous secret. */
  previousSigningSecretExpiresAt?: Date | null;
}
