export type WebhookHttpMethod = 'POST' | 'GET';

export type WebhookAuthType = 'none' | 'authorization' | 'custom_header' | 'query_param';

export interface WebhookAuthConfig {
  authType: WebhookAuthType;
  authValue?: string | null;
  authHeaderName?: string | null;
}

export interface WebhookDeliveryRequest {
  url: string;
  method: WebhookHttpMethod;
  auth: WebhookAuthConfig;
  body?: Record<string, unknown>;
  headers?: Record<string, string>;
  timeoutMs?: number;
  /**
   * Time limit for everything, including the name lookup: nothing is sent once it is aborted. The name is then resolved
   * with requests that can be stopped, and the connection goes to exactly the addresses checked there. Without a signal
   * the name is resolved by the operating system and only the request has a timeout.
   */
  signal?: AbortSignal;
}

export interface WebhookDeliveryResult {
  httpStatus: number | null;
  responseBody: string | null;
  success: boolean;
  errorMessage?: string;
}
