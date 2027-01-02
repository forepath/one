import {
  type Webhook,
  WEBHOOK_AUTH_WITH_VALUE,
  WebhookAuthType,
  WebhookHttpMethod,
  type WebhookInput,
} from '@forepath/notification-delivery-api';

import type { WebhookFormValue } from '../types/webhooks.types';

export const needsAuthValue = (type: WebhookAuthType): boolean => WEBHOOK_AUTH_WITH_VALUE.includes(type);
export const needsAuthHeader = (type: WebhookAuthType): boolean => type === WebhookAuthType.CUSTOM_HEADER;

export function toWebhookForm(webhook: Webhook | null): WebhookFormValue {
  return {
    name: webhook?.name ?? '',
    url: webhook?.url ?? '',
    httpMethod: webhook?.httpMethod ?? WebhookHttpMethod.POST,
    subscribedEvents: [...(webhook?.subscribedEvents ?? [])],
    enabled: webhook?.enabled ?? true,
    authType: webhook?.authType ?? WebhookAuthType.NONE,
    authHeaderName: webhook?.authHeaderName ?? '',
    authValue: '',
    clientId: webhook?.clientId ?? '',
  };
}

export function isWebhookFormValid(form: WebhookFormValue, hasAuthValue: boolean): boolean {
  const { name, url, subscribedEvents, authType, authHeaderName, authValue } = form;

  return Boolean(
    name.trim() &&
      url.trim() &&
      subscribedEvents.length > 0 &&
      (!needsAuthHeader(authType) || authHeaderName.trim()) &&
      (!needsAuthValue(authType) || hasAuthValue || authValue.trim()),
  );
}

/** What is sent. An empty secret is left out, so that the stored one stays. */
export function toWebhookInput(form: WebhookFormValue, hasWorkspaces: boolean): WebhookInput {
  const { name, url, httpMethod, subscribedEvents, enabled, authType, authHeaderName, authValue, clientId } = form;

  return {
    name: name.trim(),
    url: url.trim(),
    httpMethod,
    subscribedEvents: [...subscribedEvents],
    enabled,
    authType,
    ...(needsAuthHeader(authType) ? { authHeaderName: authHeaderName.trim() } : {}),
    ...(needsAuthValue(authType) && authValue.trim() ? { authValue: authValue.trim() } : {}),
    ...(hasWorkspaces ? { clientId: clientId.trim() || null } : {}),
  };
}
