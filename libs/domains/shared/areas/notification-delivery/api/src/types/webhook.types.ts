import type { WebhookAuthType, WebhookHttpMethod } from '../constants/webhook.constants';

/** What an administrator enters. */
export interface WebhookInput {
  name: string;
  url: string;
  httpMethod: WebhookHttpMethod;
  subscribedEvents: string[];
  enabled: boolean;
  authType: WebhookAuthType;
  authHeaderName?: string;
  /** Without it the stored value stays. */
  authValue?: string;
  /** `null` removes the limit to one workspace. */
  clientId?: string | null;
}

export interface Webhook {
  id: string;
  /** Goes back in the header `X-Entry-Version` when saving. */
  version: string;
  clientId?: string | null;
  name: string;
  url: string;
  httpMethod: WebhookHttpMethod;
  subscribedEvents: string[];
  enabled: boolean;
  authType: WebhookAuthType;
  authHeaderName?: string | null;
  hasAuthValue: boolean;
  consecutiveFailures: number;
  disabledReason?: string | null;
  createdAt: string;
  updatedAt: string;
  /** Only after creating the webhook and after replacing the secret. */
  signingSecret?: string;
  /** Until then deliveries also carry a signature with the previous secret. */
  previousSigningSecretExpiresAt?: string | null;
}

export interface WebhookDelivery {
  id: string;
  endpointId: string;
  eventId: string;
  eventType: string;
  payload: Record<string, unknown>;
  httpStatus?: number | null;
  responseBody?: string | null;
  success: boolean;
  attempt: number;
  errorMessage?: string | null;
  createdAt: string;
}

export interface WebhookDeliveries {
  items: WebhookDelivery[];
  total: number;
}

export interface WebhookEventType {
  type: string;
}
