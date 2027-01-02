import { promises as dnsPromises } from 'node:dns';
import * as net from 'node:net';

import {
  isPrivateOrLoopbackHost,
  isPrivateOrLoopbackIp,
  parseAllowedHosts,
} from '@forepath/shared/shared/util-network-address';

import { INTEGRATION_URL_SETTINGS } from './constants/integration-url.settings';
import { IntegrationUrlRejectedError } from './integration-url-rejected.error';

function stripIpv6Brackets(hostname: string): string {
  return hostname.replace(/^\[(.*)\]$/, '$1');
}

/** Whether the operator allowed `hostname` to resolve to private / loopback addresses. */
export function isInternalIntegrationHostAllowed(hostname: string): boolean {
  const allowed = parseAllowedHosts(INTEGRATION_URL_SETTINGS.values.allowedInternalHosts);
  const host = stripIpv6Brackets(hostname.trim().toLowerCase());

  return allowed.includes('*') || allowed.includes(host);
}

/**
 * SSRF guard for admin-configured integration base URLs (CI/CD providers, Atlassian). Only `http(s)` URLs without
 * credentials; private / loopback targets (literal IPs, `localhost`, `*.local`, and hostnames resolving to such
 * addresses) are rejected unless the host is listed in `INTEGRATION_ALLOWED_INTERNAL_HOSTS`. Called before every
 * request (and every followed redirect), so a changed DNS answer is re-checked on the next request.
 */
export async function assertOutboundIntegrationUrl(rawUrl: string): Promise<URL> {
  let url: URL;

  try {
    url = new URL(rawUrl);
  } catch {
    throw new IntegrationUrlRejectedError('Integration URL is invalid');
  }

  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw new IntegrationUrlRejectedError('Integration URL must use http(s)');
  }

  if (url.username || url.password) {
    throw new IntegrationUrlRejectedError('Integration URL must not contain credentials');
  }

  const host = stripIpv6Brackets(url.hostname.trim().toLowerCase());

  if (!host) {
    throw new IntegrationUrlRejectedError('Integration URL hostname is required');
  }

  if (isInternalIntegrationHostAllowed(host)) {
    return url;
  }

  if (isPrivateOrLoopbackHost(host)) {
    throw new IntegrationUrlRejectedError('Integration host is private or loopback and not allowlisted');
  }

  if (net.isIP(host) || INTEGRATION_URL_SETTINGS.values.nodeEnvironment === 'test') {
    return url;
  }

  let addresses: { address: string }[];

  try {
    addresses = await dnsPromises.lookup(host, { all: true, verbatim: true });
  } catch {
    throw new IntegrationUrlRejectedError('Integration host could not be resolved');
  }

  if (addresses.length === 0 || addresses.some((entry) => isPrivateOrLoopbackIp(entry.address))) {
    throw new IntegrationUrlRejectedError('Integration host resolves to a private or loopback address');
  }

  return url;
}

/** Headers without credentials, for redirects that leave the original origin. */
export function stripCredentialHeaders(headers: HeadersInit | undefined): Headers {
  const out = new Headers(headers);

  for (const name of ['authorization', 'private-token', 'cookie', 'proxy-authorization']) {
    out.delete(name);
  }

  return out;
}
