import { type LookupAddress, promises as dnsPromises } from 'node:dns';
import * as net from 'node:net';

import {
  assertSafeWebhookUrlOrThrow,
  assertWebhookAddressesArePublic,
  isInternalWebhookHostAllowed,
  WEBHOOK_DNS_RESOLUTION_FAILED_MESSAGE,
} from './webhook-endpoint-security';

const RESOLVE_TIMEOUT_MS = 1_500;
const RESOLVE_TRIES = 2;
/** Some name servers never answer for IPv6: how long to wait for the other family once one has addresses. */
const OTHER_FAMILY_WAIT_MS = 500;

/**
 * Checks a webhook URL like {@link validateWebhookUrlWithDnsOrThrow}, but asks the name servers directly instead of
 * through `dns.lookup`: a lookup occupies a thread of the process until the name server answers and cannot be stopped.
 * Here every request has its own time limit and ends with the signal. For URLs that customers enter.
 *
 * Returns the checked addresses to connect to, or null when there is nothing to resolve (literal IPs) or internal hosts
 * are allowed (development and test, where names can come from the hosts file).
 */
export async function resolvePublicWebhookAddresses(url: string, signal: AbortSignal): Promise<LookupAddress[] | null> {
  const { hostname } = assertSafeWebhookUrlOrThrow(url);

  if (isInternalWebhookHostAllowed() || net.isIP(hostname)) return null;

  const addresses = await resolveAddresses(hostname, signal);

  assertWebhookAddressesArePublic(addresses);

  return addresses;
}

async function resolveAddresses(hostname: string, signal: AbortSignal): Promise<LookupAddress[]> {
  throwIfAborted(signal);

  const resolver = new dnsPromises.Resolver({ timeout: RESOLVE_TIMEOUT_MS, tries: RESOLVE_TRIES });
  const cancel = (): void => resolver.cancel();
  let otherFamily: NodeJS.Timeout | undefined;
  const waitForOther = (found: string[]): string[] => {
    if (found.length > 0) otherFamily ??= setTimeout(cancel, OTHER_FAMILY_WAIT_MS);

    return found;
  };

  signal.addEventListener('abort', cancel, { once: true });

  try {
    const [v4, v6] = await Promise.allSettled([
      resolver.resolve4(hostname).then(waitForOther),
      resolver.resolve6(hostname).then(waitForOther),
    ]);

    throwIfAborted(signal);

    const addresses = [
      ...(v4.status === 'fulfilled' ? v4.value.map((address) => ({ address, family: 4 })) : []),
      ...(v6.status === 'fulfilled' ? v6.value.map((address) => ({ address, family: 6 })) : []),
    ];

    if (addresses.length === 0) throw new Error(WEBHOOK_DNS_RESOLUTION_FAILED_MESSAGE);

    return addresses;
  } finally {
    clearTimeout(otherFamily);
    signal.removeEventListener('abort', cancel);
  }
}

function throwIfAborted(signal: AbortSignal): void {
  if (signal.aborted) throw Object.assign(new Error('The operation was aborted'), { name: 'AbortError' });
}
