import { type AgenstraEvent, type NoticeData, textOf } from '@agenstra/notifications-api';
import type { ProviderNotice } from '@forepath/agenstra/backend/util-contributor-host';
import {
  IN_APP_NOTIFICATION_TYPE_PATTERN,
  type InAppDelivery,
  type InAppNotice,
  INSTANCE_SCOPE_KEY,
  type PublishedEvent,
  sanitizeInAppParams,
} from '@forepath/notification-delivery-api';

import {
  MAX_PROVIDER_CODE_LENGTH,
  MAX_PROVIDER_MESSAGE_LENGTH,
  PROVIDER_NOTICE_LIMIT,
} from '../constants/notice-limits.constants';
import type { ProviderProblem } from '../types/provider-notices.types';

import { listNoticeRooms } from './notice-rooms.utils';
import { pickNoticeParams } from './notices.utils';

type Message = NonNullable<ProviderNotice['defaultMessage']>;
type Recovery = NonNullable<Parameters<InAppDelivery['resolve']>[2]>;

const toSeverity = (value: unknown): ProviderNotice['severity'] =>
  value === 'success' || value === 'warning' || value === 'danger' ? value : 'info';
const toObject = (value: unknown): NoticeData | null =>
  value && typeof value === 'object' ? (value as NoticeData) : null;

/** Key of a provider as the start of a code (`hetzner`, `digital_ocean`). `null` when it cannot be one. */
export function normalizeProviderKey(providerKey: string): string | null {
  const key = String(providerKey ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '');

  return /^[a-z][a-z0-9_]*$/.test(key) && key.length <= 48 ? key : null;
}

/** `<provider>.<code>`. A code that already starts with the provider stays as it is. `null` for invalid codes. */
export function qualifyProviderNoticeCode(providerKey: string, code: string): string | null {
  const key = normalizeProviderKey(providerKey);
  const raw = String(code ?? '').trim();

  if (!key || !raw || raw.length > MAX_PROVIDER_CODE_LENGTH) return null;

  const qualified = raw.startsWith(`${key}.`) ? raw : `${key}.${raw}`;

  return qualified.length <= MAX_PROVIDER_CODE_LENGTH && IN_APP_NOTIFICATION_TYPE_PATTERN.test(qualified)
    ? qualified
    : null;
}

/** Key of the problem that a provider reports. It starts with `provider:`, so it never meets one of an event. */
export const providerNoticeResolveKey = (code: string, clientId: string | null | undefined): string =>
  `provider:${code}:${clientId || 'instance'}`;

/** Trimmed and shortened texts, `undefined` when nothing is left. */
export function toProviderMessage(message: ProviderNotice['defaultMessage']): Message | undefined {
  const result: Message = {};

  for (const locale of ['en', 'de'] as const) {
    const text = textOf(toObject(message) ?? {}, locale)
      .trim()
      .slice(0, MAX_PROVIDER_MESSAGE_LENGTH);

    if (text) result[locale] = text;
  }

  return result.en || result.de ? result : undefined;
}

/** Event `provider.notice`. */
export function toProviderNoticeEvent(
  { providerKey, code, clientId }: ProviderProblem,
  { severity, params, defaultMessage }: ProviderNotice,
): AgenstraEvent {
  const message = toProviderMessage(defaultMessage);

  return {
    clientId: clientId ?? undefined,
    data: {
      providerKey,
      code,
      severity: toSeverity(severity),
      clientId,
      params: toObject(params) ? { ...sanitizeInAppParams(params as Record<string, unknown>) } : {},
      ...(message ? { defaultMessage: message } : {}),
    },
  };
}

/** Notice in the consoles for the event `provider.notice`. Warnings and errors stay open until they are resolved. */
export function toProviderNotice({ data, clientId }: PublishedEvent): InAppNotice | null {
  const fields: NoticeData = data ?? {};
  const providerKey = textOf(fields, 'providerKey');
  const code = textOf(fields, 'code');

  if (!providerKey || !code) return null;

  const severity = toSeverity(fields['severity']);
  const params = toObject(fields['params']) ?? {};
  const message = toObject(fields['defaultMessage']);

  return {
    message: {
      rooms: listNoticeRooms('workspace', clientId, fields),
      draft: {
        type: 'provider.notice',
        severity,
        source: providerKey,
        params: { ...pickNoticeParams(params, Object.keys(params)), providerKey, code, clientId: clientId ?? null },
        ...(message
          ? { defaultMessage: { en: textOf(message, 'en') || undefined, de: textOf(message, 'de') || undefined } }
          : {}),
        ...(severity === 'warning' || severity === 'danger'
          ? { resolveKey: providerNoticeResolveKey(code, clientId) }
          : {}),
      },
      limit: { key: `${providerKey}:${clientId ?? ''}`, ...PROVIDER_NOTICE_LIMIT },
    },
  };
}

/** Good news for those who got the notice. */
export const toProviderRecovery = (
  { providerKey, code, clientId }: ProviderProblem,
  defaultMessage: Message,
): Recovery => ({
  audience: { scopeKey: INSTANCE_SCOPE_KEY, rooms: listNoticeRooms('workspace', clientId ?? undefined, {}) },
  draft: {
    type: 'provider.notice',
    severity: 'success',
    source: providerKey,
    params: { providerKey, code, clientId, resolved: true },
    defaultMessage,
  },
});
