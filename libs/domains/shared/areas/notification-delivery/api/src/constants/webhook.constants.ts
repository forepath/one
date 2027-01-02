/** Name of the area for live notices. */
export const NOTIFICATION_DELIVERY_AREA = 'notification-delivery';

export const WebhookHttpMethod = { POST: 'POST', GET: 'GET' } as const;
export type WebhookHttpMethod = (typeof WebhookHttpMethod)[keyof typeof WebhookHttpMethod];

export const WebhookAuthType = {
  NONE: 'none',
  AUTHORIZATION: 'authorization',
  CUSTOM_HEADER: 'custom_header',
  QUERY_PARAM: 'query_param',
} as const;
export type WebhookAuthType = (typeof WebhookAuthType)[keyof typeof WebhookAuthType];

/** Kinds of sign-in that need a secret. */
export const WEBHOOK_AUTH_WITH_VALUE: readonly WebhookAuthType[] = [
  WebhookAuthType.AUTHORIZATION,
  WebhookAuthType.CUSTOM_HEADER,
  WebhookAuthType.QUERY_PARAM,
];
