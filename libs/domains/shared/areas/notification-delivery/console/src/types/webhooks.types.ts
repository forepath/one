import type { Webhook, WebhookAuthType, WebhookHttpMethod } from '@forepath/notification-delivery-api';

export interface WebhookQuery {
  search: string;
  page: number;
  pageSize: number;
}

export type WebhookBulkKind = 'test' | 'enable' | 'disable' | 'delete';
export type WebhookAction =
  | 'deliveries'
  | 'test'
  | 'edit'
  | 'rotate-secret'
  | 'enable'
  | 'disable'
  | 'copy-id'
  | 'delete';

/** The form. Empty texts stand for nothing. */
export interface WebhookFormValue {
  name: string;
  url: string;
  httpMethod: WebhookHttpMethod;
  subscribedEvents: string[];
  enabled: boolean;
  authType: WebhookAuthType;
  authHeaderName: string;
  authValue: string;
  clientId: string;
}

/** A new secret. It is shown once. */
export interface RevealedSecret {
  webhookId: string;
  signingSecret: string;
  /** Until when the previous one is valid. */
  previousExpiresAt: string | null;
}

export interface WebhookSaveFailure {
  error: string;
  /** The webhook as somebody else has saved it in the meantime. */
  conflict: Webhook | null;
}
