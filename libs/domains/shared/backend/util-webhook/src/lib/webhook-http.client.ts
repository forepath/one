import type { LookupAddress } from 'node:dns';

import { Logger } from '@nestjs/common';

import { applyWebhookAuth } from './webhook-auth-applicator';
import {
  validateWebhookUrlWithDnsOrThrow,
  WEBHOOK_DNS_PRIVATE_MESSAGE,
  WEBHOOK_DNS_RESOLUTION_FAILED_MESSAGE,
} from './webhook-endpoint-security';
import { type PinnedWebhookResponse, sendPinnedWebhookRequest } from './webhook-pinned-request';
import { resolvePublicWebhookAddresses } from './webhook-resolver';
import { WEBHOOK_MAX_RESPONSE_BODY_CHARS } from './webhook-response.util';
import type { WebhookDeliveryRequest, WebhookDeliveryResult } from './webhook.types';

export {
  assertProductionWebhookEscapeHatchesDisabled,
  assertPublicHttpsWebhookUrl,
  assertSafeWebhookUrlOrThrow,
  assertWebhookHostnameResolvesToPublicIps,
  validateWebhookUrlWithDnsOrThrow,
} from './webhook-endpoint-security';

const DEFAULT_TIMEOUT_MS = 15_000;
const MAX_REDIRECTS = 0;

/** Response bodies are read up to this many bytes (8 KiB) and the rest of the stream is discarded. */
export const WEBHOOK_MAX_RESPONSE_BODY_BYTES = 8_192;

const logger = new Logger('WebhookHttpClient');

/**
 * Maps transport errors to messages that are stored in delivery logs and shown to admins: SSRF / DNS rejections
 * keep their fixed text, timeouts and network errors get a generic message (details are logged).
 */
function toClientErrorMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);

  if (message === WEBHOOK_DNS_PRIVATE_MESSAGE || message === WEBHOOK_DNS_RESOLUTION_FAILED_MESSAGE) {
    return message;
  }

  const code = (error as NodeJS.ErrnoException | undefined)?.code;

  if ((error instanceof Error && error.name === 'AbortError') || code === 'ABORT_ERR') {
    return 'Webhook delivery timed out';
  }

  if (code === 'ENOTFOUND' || code === 'EAI_AGAIN') {
    return WEBHOOK_DNS_RESOLUTION_FAILED_MESSAGE;
  }

  return code ? `Webhook delivery failed (${code})` : 'Webhook delivery failed';
}

function flattenEnvelopeToQuery(body: Record<string, unknown>): Record<string, string> {
  const params: Record<string, string> = {};

  for (const [key, value] of Object.entries(body)) {
    if (value === null || value === undefined) {
      continue;
    }

    params[key] = typeof value === 'string' ? value : JSON.stringify(value);
  }

  return params;
}

/**
 * Delivers webhooks over `node:http(s)` with the connection pinned to DNS answers that passed the SSRF check (see
 * {@link sendPinnedWebhookRequest}), no redirects, a timeout and a bounded response read.
 */
export class WebhookHttpClient {
  async deliver(request: WebhookDeliveryRequest): Promise<WebhookDeliveryResult> {
    let addresses: LookupAddress[] | undefined;

    try {
      if (request.signal) {
        addresses = (await resolvePublicWebhookAddresses(request.url, request.signal)) ?? undefined;
      } else {
        await validateWebhookUrlWithDnsOrThrow(request.url);
      }
    } catch (error) {
      return {
        httpStatus: null,
        responseBody: null,
        success: false,
        errorMessage: request.signal?.aborted
          ? toClientErrorMessage(error)
          : error instanceof Error
            ? error.message
            : 'Webhook URL rejected',
      };
    }

    const timeoutMs = request.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    const applied = applyWebhookAuth(request.auth);
    const url = new URL(request.url);

    for (const [key, value] of Object.entries(applied.queryParams)) {
      url.searchParams.set(key, value);
    }

    const headers: Record<string, string> = {
      'User-Agent': 'Forepath-Webhooks/1.0',
      ...request.headers,
      ...applied.headers,
    };
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);
    const signal = request.signal ? AbortSignal.any([controller.signal, request.signal]) : controller.signal;

    try {
      if (request.method === 'GET') {
        if (request.body) {
          for (const [key, value] of Object.entries(flattenEnvelopeToQuery(request.body))) {
            url.searchParams.set(key, value);
          }
        }

        const response = await sendPinnedWebhookRequest({
          url,
          method: 'GET',
          headers,
          signal,
          ...(addresses ? { addresses } : {}),
          maxResponseBytes: WEBHOOK_MAX_RESPONSE_BODY_BYTES,
        });

        return this.toResult(response);
      }

      headers['Content-Type'] = 'application/json';
      const response = await sendPinnedWebhookRequest({
        url,
        method: 'POST',
        headers,
        body: JSON.stringify(request.body ?? {}),
        signal,
        ...(addresses ? { addresses } : {}),
        maxResponseBytes: WEBHOOK_MAX_RESPONSE_BODY_BYTES,
      });

      return this.toResult(response);
    } catch (error) {
      logger.warn(`Webhook delivery to ${url.host} failed: ${error instanceof Error ? error.message : String(error)}`);

      return {
        httpStatus: null,
        responseBody: null,
        success: false,
        errorMessage: toClientErrorMessage(error),
      };
    } finally {
      clearTimeout(timeout);
    }
  }

  private toResult(response: PinnedWebhookResponse): WebhookDeliveryResult {
    const ok = response.status >= 200 && response.status < 300;

    if (response.status >= 300 && response.status < 400) {
      return {
        httpStatus: response.status,
        responseBody: null,
        success: false,
        errorMessage: `HTTP redirects are not allowed (received ${response.status})`,
      };
    }

    const text =
      response.text.length > WEBHOOK_MAX_RESPONSE_BODY_CHARS
        ? response.text.slice(0, WEBHOOK_MAX_RESPONSE_BODY_CHARS)
        : response.text;
    const responseBody = response.truncated || text !== response.text ? `${text}…[truncated]` : text;

    return {
      httpStatus: response.status,
      responseBody,
      success: ok,
      errorMessage: ok ? undefined : `HTTP ${response.status}`,
    };
  }
}

/** @internal Exported for unit tests only. */
export const WEBHOOK_HTTP_CLIENT_MAX_REDIRECTS = MAX_REDIRECTS;
