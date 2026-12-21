import { IN_APP_NOTIFICATION_TYPE_PATTERN, sanitizeInAppParams } from '@forepath/shared/backend';
import { Logger } from '@nestjs/common';

import { providerNoticeResolveKey } from '../notifications/agenstra-in-app-notification.rules';
import type { AgenstraNotificationPublisher } from '../notifications/agenstra-notification.publisher';

export type ProviderNoticeSeverity = 'success' | 'info' | 'warning' | 'danger';

/**
 * Notice of a pluggable provider (provisioning, context import). Ids, names and counts only: never credentials,
 * tokens, URLs with credentials or raw provider error texts.
 */
export interface ProviderNotice {
  /** Provider-local code (`quota_low`); published as `<providerKey>.<code>`. A code already prefixed is kept. */
  code: string;
  severity: ProviderNoticeSeverity;
  /** Primitive values for the console text (non-primitive values are dropped). */
  params?: Record<string, string | number | boolean | null>;
  /** Plain-text message for consoles without a presenter for the code. */
  defaultMessage?: { en?: string; de?: string };
  /** Workspace the notice belongs to (defaults to the workspace of the call, if any). */
  clientId?: string | null;
}

/**
 * The condition behind an earlier warning / error notice cleared (e.g. the quota is sufficient again). Resolves the
 * open notices with the same code and workspace; `recovery` is sent only when one was open.
 */
export interface ProviderNoticeResolution {
  /** Code of the notice to resolve (as passed to the sink; qualified the same way). */
  code: string;
  /** Workspace of the notice (a bound workspace wins). */
  clientId?: string | null;
  /** Plain-text "back to normal" message (severity success). */
  recovery?: { defaultMessage: { en?: string; de?: string } };
}

/** Optional sink in a provider's call context; it never throws. */
export interface ProviderNotifySink {
  (notice: ProviderNotice): void;
  /** Resolves earlier notices (see {@link ProviderNoticeResolution}); optional for custom sinks. */
  resolve?: (resolution: ProviderNoticeResolution) => void;
}

const SEVERITIES: readonly ProviderNoticeSeverity[] = ['success', 'info', 'warning', 'danger'];
const MAX_CODE_LENGTH = 120;
const MAX_MESSAGE_LENGTH = 500;
const logger = new Logger('ProviderNotice');

/** Provider key as a code segment (`hetzner`, `digital_ocean`); `null` when it cannot be one. */
export function normalizeProviderKey(providerKey: string): string | null {
  const key = String(providerKey ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '');

  return /^[a-z][a-z0-9_]*$/.test(key) && key.length <= 48 ? key : null;
}

/** `<providerKey>.<code>` (an already qualified code is kept); `null` when the result is no valid code. */
export function qualifyProviderNoticeCode(providerKey: string, code: string): string | null {
  const key = normalizeProviderKey(providerKey);
  const raw = String(code ?? '').trim();

  if (!key || !raw || raw.length > MAX_CODE_LENGTH) {
    return null;
  }

  const qualified = raw.startsWith(`${key}.`) ? raw : `${key}.${raw}`;

  return qualified.length <= MAX_CODE_LENGTH && IN_APP_NOTIFICATION_TYPE_PATTERN.test(qualified) ? qualified : null;
}

/** Primitive params with the same caps as the in-app channel (key pattern, string length, count). */
function primitiveParams(
  params: ProviderNotice['params'],
): Record<string, string | number | boolean | null> | undefined {
  if (!params || typeof params !== 'object') {
    return undefined;
  }

  return sanitizeInAppParams(params as Record<string, unknown>);
}

function defaultMessage(message: ProviderNotice['defaultMessage']): { en?: string; de?: string } | undefined {
  if (!message || typeof message !== 'object') {
    return undefined;
  }

  const result: { en?: string; de?: string } = {};

  for (const locale of ['en', 'de'] as const) {
    const text = message[locale];

    if (typeof text === 'string' && text.trim()) {
      result[locale] = text.trim().slice(0, MAX_MESSAGE_LENGTH);
    }
  }

  return result.en || result.de ? result : undefined;
}

/**
 * Sink handed to a provider call: publishes `provider.notice` (webhook + in-app notification, see the in-app rules).
 * Invalid notices are dropped with a warning; the sink never throws into the provider.
 */
export function createProviderNotifySink(
  publisher:
    | (Pick<AgenstraNotificationPublisher, 'publishProviderNotice'> &
        Partial<Pick<AgenstraNotificationPublisher, 'resolveProviderNotice'>>)
    | null
    | undefined,
  providerKey: string,
  defaults: { clientId?: string | null } = {},
): ProviderNotifySink {
  const sink: ProviderNotifySink = (notice) => {
    try {
      if (!publisher || !notice) {
        return;
      }

      const key = normalizeProviderKey(providerKey);
      const code = qualifyProviderNoticeCode(providerKey, notice.code);

      if (!key || !code) {
        logger.warn(`Dropped provider notice with invalid code from "${String(providerKey)}"`);

        return;
      }

      publisher.publishProviderNotice({
        providerKey: key,
        code,
        severity: SEVERITIES.includes(notice.severity) ? notice.severity : 'info',
        // A bound workspace always wins: a provider running for one workspace cannot address another one.
        clientId: defaults.clientId ?? notice.clientId ?? null,
        params: primitiveParams(notice.params),
        defaultMessage: defaultMessage(notice.defaultMessage),
      });
    } catch (error) {
      logger.warn(`Provider notice failed: ${(error as Error)?.message ?? error}`);
    }
  };

  sink.resolve = (resolution) => {
    try {
      if (!publisher?.resolveProviderNotice || !resolution) {
        return;
      }

      const key = normalizeProviderKey(providerKey);
      const code = qualifyProviderNoticeCode(providerKey, resolution.code);

      if (!key || !code) {
        logger.warn(`Dropped provider notice resolution with invalid code from "${String(providerKey)}"`);

        return;
      }

      const clientId = defaults.clientId ?? resolution.clientId ?? null;
      const recovery = defaultMessage(resolution.recovery?.defaultMessage);

      publisher.resolveProviderNotice({
        providerKey: key,
        code,
        clientId,
        resolveKey: providerNoticeResolveKey(code, clientId),
        ...(recovery ? { recovery: { defaultMessage: recovery } } : {}),
      });
    } catch (error) {
      logger.warn(`Provider notice resolution failed: ${(error as Error)?.message ?? error}`);
    }
  };

  return sink;
}
