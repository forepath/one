import { promises as dnsPromises } from 'node:dns';
import * as net from 'node:net';

import { recordSharedCounter } from '@forepath/shared/backend/util-otel';
import { isDevelopmentLikeEnvironment, isProductionLikeEnvironment } from '@forepath/shared/backend/util-security';
import {
  isDevSelfHost,
  isPrivateOrLoopbackHost,
  isPrivateOrLoopbackIp,
} from '@forepath/shared/shared/util-network-address';
import { Logger } from '@nestjs/common';

export interface WebhookProductionSafetyLogger {
  error(message: string): void;
}

const logger = new Logger('WebhookEndpointSecurity');

/** Generic message for DNS failures: resolver details stay in the logs. */
export const WEBHOOK_DNS_RESOLUTION_FAILED_MESSAGE = 'Webhook URL hostname could not be resolved';
export const WEBHOOK_DNS_PRIVATE_MESSAGE = 'Webhook URL hostname resolves to a private or loopback address';

/**
 * Private / loopback targets are only allowed in explicit development / test runs (or with the escape hatch, which
 * {@link assertProductionWebhookEscapeHatchesDisabled} refuses in production-like runs). An unset `NODE_ENV` counts
 * as production.
 */
export function isInternalWebhookHostAllowed(): boolean {
  return isDevelopmentLikeEnvironment() || process.env.WEBHOOK_ALLOW_INTERNAL_HOST?.trim().toLowerCase() === 'true';
}

function allowInsecureWebhookHttp(): boolean {
  return isDevelopmentLikeEnvironment() || process.env.WEBHOOK_ALLOW_INSECURE_HTTP?.trim().toLowerCase() === 'true';
}

function rejectUnsafeWebhookUrl(reason: string, message: string): never {
  recordSharedCounter('ssrf.guard.blocked_total', { guard: 'webhook', reason });
  throw new Error(message);
}

/**
 * SSRF guardrails for admin-configured outbound webhook URLs.
 *
 * Mirrors `client-endpoint-security.ts`: blocks URL credentials, validates protocol/host,
 * and rejects private/loopback targets unless explicitly allowed in development / test.
 */
export function assertSafeWebhookUrlOrThrow(urlString: string): URL {
  const trimmed = urlString.trim();
  let parsed: URL;

  try {
    parsed = new URL(trimmed);
  } catch {
    rejectUnsafeWebhookUrl('invalid_url', 'Webhook URL must be a valid URL');
  }

  if (parsed.username || parsed.password) {
    rejectUnsafeWebhookUrl('embedded_credentials', 'Webhook URL must not contain username/password');
  }

  if (parsed.protocol === 'http:') {
    if (!allowInsecureWebhookHttp()) {
      rejectUnsafeWebhookUrl('insecure_http', 'Webhook URL must use HTTPS');
    }
  } else if (parsed.protocol !== 'https:') {
    rejectUnsafeWebhookUrl('invalid_protocol', 'Webhook URL must use HTTPS');
  }

  const host = parsed.hostname.trim().toLowerCase();

  if (!host) {
    rejectUnsafeWebhookUrl('missing_hostname', 'Webhook URL hostname is required');
  }

  if (!isInternalWebhookHostAllowed()) {
    if (!net.isIP(host) && isPrivateOrLoopbackHost(host)) {
      rejectUnsafeWebhookUrl('private_host', 'Webhook URL must not target private or loopback addresses');
    }

    if (net.isIP(host) && isPrivateOrLoopbackIp(host)) {
      rejectUnsafeWebhookUrl('private_ip', 'Webhook URL must not target private or loopback addresses');
    }
  }

  return parsed;
}

/** @deprecated Prefer {@link assertSafeWebhookUrlOrThrow} or {@link validateWebhookUrlWithDnsOrThrow}. */
export function assertPublicHttpsWebhookUrl(url: string): void {
  assertSafeWebhookUrlOrThrow(url);
}

/**
 * Resolves hostname to addresses and rejects private/loopback ranges (defense-in-depth vs DNS rebinding).
 * Skipped for literal IPs, test mode, dev self-hosts, or when internal hosts are explicitly allowed.
 */
export async function assertWebhookHostnameResolvesToPublicIps(hostname: string): Promise<void> {
  if (isInternalWebhookHostAllowed()) {
    return;
  }

  if (net.isIP(hostname)) {
    return;
  }

  const host = hostname.trim().toLowerCase();

  if (isDevSelfHost(host)) {
    return;
  }

  let results: Array<{ address: string }>;

  try {
    results = await dnsPromises.lookup(host, { all: true, verbatim: true });
  } catch (error) {
    logger.warn(
      `Webhook hostname ${host} could not be resolved: ${error instanceof Error ? error.message : String(error)}`,
    );
    rejectUnsafeWebhookUrl('dns_resolution_failed', WEBHOOK_DNS_RESOLUTION_FAILED_MESSAGE);
  }

  assertWebhookAddressesArePublic(results);
}

/**
 * Rejects an empty resolution or any private / loopback address. Used for the pre-flight check and for every
 * connect-time resolution of the delivery client (DNS rebinding).
 */
export function assertWebhookAddressesArePublic(addresses: ReadonlyArray<{ address: string }>): void {
  if (addresses.length === 0) {
    rejectUnsafeWebhookUrl('dns_resolution_failed', WEBHOOK_DNS_RESOLUTION_FAILED_MESSAGE);
  }

  for (const entry of addresses) {
    if (isPrivateOrLoopbackIp(entry.address)) {
      rejectUnsafeWebhookUrl('dns_private', WEBHOOK_DNS_PRIVATE_MESSAGE);
    }
  }
}

export async function validateWebhookUrlWithDnsOrThrow(urlString: string): Promise<URL> {
  const url = assertSafeWebhookUrlOrThrow(urlString);

  await assertWebhookHostnameResolvesToPublicIps(url.hostname);

  return url;
}

/**
 * Exit the process in production-like runs (anything but an explicit `NODE_ENV=development` / `test`) when webhook
 * SSRF escape hatches are enabled.
 */
export function assertProductionWebhookEscapeHatchesDisabled(logger?: WebhookProductionSafetyLogger): void {
  if (!isProductionLikeEnvironment()) {
    return;
  }

  if (process.env.WEBHOOK_ALLOW_INTERNAL_HOST?.trim().toLowerCase() === 'true') {
    const message = 'FATAL: WEBHOOK_ALLOW_INTERNAL_HOST=true is not allowed in production. Exiting.';

    logger?.error(message);
    process.stderr.write(`${message}\n`);
    process.exit(1);
  }

  if (process.env.WEBHOOK_ALLOW_INSECURE_HTTP?.trim().toLowerCase() === 'true') {
    const message = 'FATAL: WEBHOOK_ALLOW_INSECURE_HTTP=true is not allowed in production. Exiting.';

    logger?.error(message);
    process.stderr.write(`${message}\n`);
    process.exit(1);
  }
}
