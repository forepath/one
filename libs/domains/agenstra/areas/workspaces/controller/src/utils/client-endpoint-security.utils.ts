import * as dns from 'node:dns';
import { promises as dnsPromises } from 'node:dns';
import * as http from 'node:http';
import * as https from 'node:https';
import type { LookupFunction } from 'node:net';
import * as net from 'node:net';

import type { CallLogger } from '@agenstra/workspaces-api';
import { stripTrailingSlashes } from '@forepath/shared/backend/util-security';
import {
  isDevSelfHost,
  isPrivateOrLoopbackHost,
  isPrivateOrLoopbackIp,
  parseAllowedHosts,
} from '@forepath/shared/shared/util-network-address';
import { BadRequestException } from '@nestjs/common';

import { WORKSPACES_SETTINGS } from '../constants/workspaces.settings';

function allowInternalClientEndpointHost(): boolean {
  return WORKSPACES_SETTINGS.values.allowsInternalHosts;
}

function getAllowedClientEndpointHosts(): string[] {
  return parseAllowedHosts(WORKSPACES_SETTINGS.values.allowedHosts);
}

function isAllowAllHostsConfigured(allowedHosts: string[]): boolean {
  return allowedHosts.includes('*');
}

export interface ClientEndpointTlsPolicy {
  rejectUnauthorized: boolean;
}

/** The insecure-TLS warning is emitted once per process; the policy is read on every outbound request. */
let insecureTlsWarningLogged = false;

/** Test hook: allow the one-time insecure-TLS warning to be emitted again. */
export function resetClientEndpointTlsWarningForTests(): void {
  insecureTlsWarningLogged = false;
}

export function getClientEndpointTlsPolicy(logger?: Pick<CallLogger, 'warn'>): ClientEndpointTlsPolicy {
  if (WORKSPACES_SETTINGS.values.checksCertificates) {
    return { rejectUnauthorized: true };
  }

  if (WORKSPACES_SETTINGS.values.nodeEnv === 'production') {
    throw new Error('CLIENT_ENDPOINT_TLS_REJECT_UNAUTHORIZED=false is not allowed in production');
  }

  if (logger && !insecureTlsWarningLogged) {
    insecureTlsWarningLogged = true;
    logger.warn('CLIENT_ENDPOINT_TLS_REJECT_UNAUTHORIZED=false: TLS verification is disabled (development only).');
  }

  return { rejectUnauthorized: false };
}

/**
 * SSRF guardrails for client-controlled workspace endpoints (agent-manager base URL).
 *
 * - Validates URL shape; blocks credentials in URL; http(s) only.
 * - Production: HTTPS unless `CLIENT_ENDPOINT_ALLOW_INSECURE_HTTP=true` (mirrors `CONFIG_ALLOW_INSECURE_HTTP`).
 * - Optional hostname allowlist: `CLIENT_ENDPOINT_ALLOWED_HOSTS` (comma-separated, or `*`).
 * - Private / loopback hostnames and literal private IPs are rejected unless
 *   `CLIENT_ENDPOINT_ALLOW_INTERNAL_HOST=true` (mirrors `CONFIG_ALLOW_INTERNAL_HOST`).
 */
export function assertSafeClientEndpointOrThrow(endpoint: string): URL {
  const trimmed = endpoint.trim();
  let url: URL;

  try {
    url = new URL(trimmed);
  } catch {
    throw new BadRequestException('Client endpoint must be a valid URL');
  }

  if (url.username || url.password) {
    throw new BadRequestException('Client endpoint must not contain username/password');
  }

  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw new BadRequestException('Client endpoint must use http(s)');
  }

  const allowInsecureHttp = WORKSPACES_SETTINGS.values.allowsInsecureHttp;
  const isProduction = WORKSPACES_SETTINGS.values.nodeEnv === 'production';

  if (url.protocol === 'http:' && isProduction && !allowInsecureHttp) {
    throw new BadRequestException(
      'Client endpoint must use https (set CLIENT_ENDPOINT_ALLOW_INSECURE_HTTP=true to allow http)',
    );
  }

  const host = url.hostname.trim().toLowerCase();

  if (!host) {
    throw new BadRequestException('Client endpoint hostname is required');
  }

  const allowedHosts = getAllowedClientEndpointHosts();

  if (allowedHosts.length > 0 && !isAllowAllHostsConfigured(allowedHosts) && !allowedHosts.includes(host)) {
    throw new BadRequestException('Client endpoint host is not in allowlist');
  }

  if (!allowInternalClientEndpointHost()) {
    if (!net.isIP(host) && isPrivateOrLoopbackHost(host)) {
      throw new BadRequestException('Client endpoint hostname is not allowed');
    }

    if (net.isIP(host) && isPrivateOrLoopbackIp(host)) {
      throw new BadRequestException('Client endpoint must not target private or loopback IP ranges');
    }
  }

  return url;
}

/**
 * Resolves hostname to addresses and rejects private/loopback ranges (defense-in-depth vs DNS rebinding).
 * Skipped for literal IPs, test mode, dev self-hosts, or when `CLIENT_ENDPOINT_ALLOW_INTERNAL_HOST=true`
 * (same idea as CONFIG: skipping DNS rebinding checks is tied to `CLIENT_ENDPOINT_ALLOW_INTERNAL_HOST`.)
 */
export async function assertClientEndpointHostnameResolvesToPublicIps(hostname: string): Promise<void> {
  if (allowInternalClientEndpointHost()) {
    return;
  }

  if (WORKSPACES_SETTINGS.values.nodeEnv === 'test') {
    return;
  }

  if (net.isIP(hostname)) {
    return;
  }

  const host = hostname.trim().toLowerCase();

  if (isDevSelfHost(host)) {
    return;
  }

  try {
    const results = await dnsPromises.lookup(hostname, { all: true, verbatim: true });

    for (const entry of results) {
      if (isPrivateOrLoopbackIp(entry.address)) {
        throw new BadRequestException('Client endpoint hostname resolves to a private or loopback address');
      }
    }
  } catch (error) {
    if (error instanceof BadRequestException) {
      throw error;
    }

    const message = error instanceof Error ? error.message : String(error);

    throw new BadRequestException(`Client endpoint hostname could not be resolved: ${message}`);
  }
}

/**
 * Validates client endpoint URL synchronously, then ensures DNS does not point to private/loopback space.
 */
export async function validateClientEndpointWithDnsOrThrow(endpoint: string): Promise<URL> {
  const url = assertSafeClientEndpointOrThrow(endpoint);

  // URL hostnames keep IPv6 brackets ("[2001:db8::1]"); strip them so literals are recognized as IPs.
  await assertClientEndpointHostnameResolvesToPublicIps(url.hostname.replace(/^\[(.*)\]$/, '$1'));

  return url;
}

export interface ProductionAllowlistLogger {
  error(message: string): void;
}

/**
 * Exit the process in production if client endpoint allowlist is not configured (SSRF hard requirement).
 */
export function assertProductionClientEndpointAllowlistConfigured(logger?: ProductionAllowlistLogger): void {
  if (WORKSPACES_SETTINGS.values.nodeEnv !== 'production') {
    return;
  }

  if (!WORKSPACES_SETTINGS.values.allowedHosts) {
    const msg = 'FATAL: CLIENT_ENDPOINT_ALLOWED_HOSTS must be set in production for agent-controller. Exiting.';

    logger?.error(msg);
    process.stderr.write(`${msg}\n`);
    process.exit(1);
  }
}

/**
 * DNS lookup for outbound requests to client-controlled hosts that rejects private / loopback addresses **at
 * connection time** (pass as `lookup` to node:http(s)). Unlike a separate resolve-then-connect check this cannot be
 * bypassed by DNS rebinding. Same exemptions as {@link assertClientEndpointHostnameResolvesToPublicIps}.
 */
export function createPublicAddressLookup(): LookupFunction {
  return ((hostname: string, options: dns.LookupOptions, callback: (...args: unknown[]) => void) => {
    const wantsAll = options?.all === true;

    dns.lookup(hostname, { ...options, all: true }, (error, addresses) => {
      if (error) {
        callback(error);

        return;
      }

      const list = addresses as dns.LookupAddress[];
      const host = hostname.trim().toLowerCase();
      const exempt =
        allowInternalClientEndpointHost() || WORKSPACES_SETTINGS.values.nodeEnv === 'test' || isDevSelfHost(host);

      if (list.length === 0 || (!exempt && list.some((entry) => isPrivateOrLoopbackIp(entry.address)))) {
        callback(
          Object.assign(new Error('Client endpoint hostname resolves to a private or loopback address'), {
            code: 'EACCES',
          }),
        );

        return;
      }

      if (wantsAll) {
        callback(null, list);
      } else {
        callback(null, list[0].address, list[0].family);
      }
    });
  }) as unknown as LookupFunction;
}

/**
 * Non-pooling HTTP(S) agent for socket.io connections to client endpoints whose connections resolve through
 * {@link createPublicAddressLookup}. socket.io-client re-resolves DNS on every reconnect and sends fresh credentials,
 * so pinning each connection to a validated public address prevents DNS rebinding from collecting manager tokens.
 */
export function createPinnedSocketAgent(endpointUrl: string, rejectUnauthorized: boolean): http.Agent {
  const lookup = createPublicAddressLookup();
  const secure = /^(wss|https):/i.test(endpointUrl);

  return secure
    ? new https.Agent({ keepAlive: false, lookup, rejectUnauthorized })
    : new http.Agent({ keepAlive: false, lookup });
}

/**
 * Canonical form of a workspace endpoint for comparisons (scheme + host lower-cased, default port and trailing
 * slashes dropped). Invalid URLs fall back to the trimmed, lower-cased input.
 */
export function normalizeClientEndpoint(endpoint: string | null | undefined): string {
  const trimmed = (endpoint ?? '').trim();

  try {
    const url = new URL(trimmed);
    const path = stripTrailingSlashes(url.pathname);

    return `${url.protocol}//${url.host}${path}`.toLowerCase();
  } catch {
    return stripTrailingSlashes(trimmed).toLowerCase();
  }
}
