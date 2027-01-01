import { lookup as dnsLookup, type LookupAddress, type LookupOptions } from 'node:dns';
import * as http from 'node:http';
import * as https from 'node:https';
import type { LookupFunction } from 'node:net';
import { Readable } from 'node:stream';

import { readResponseTextWithLimit } from '@forepath/shared/backend/util-security';

import { assertWebhookAddressesArePublic, isInternalWebhookHostAllowed } from './webhook-endpoint-security';

export interface PinnedWebhookRequest {
  url: URL;
  method: 'GET' | 'POST';
  headers: Record<string, string>;
  body?: string;
  signal: AbortSignal;
  maxResponseBytes: number;
  /** Addresses resolved before; the connection goes only to these. Without them the host is resolved on connect. */
  addresses?: LookupAddress[];
}

export interface PinnedWebhookResponse {
  status: number;
  text: string;
  truncated: boolean;
}

type LookupCallback = (error: NodeJS.ErrnoException | null, address: string | LookupAddress[], family?: number) => void;

/**
 * `net.connect` lookup that resolves the hostname once, rejects the connection when any resolved address is private
 * or loopback, and hands exactly the validated addresses to the socket. The connection therefore goes to an address
 * that passed the SSRF check: a second (rebinding) DNS answer between check and connect is impossible.
 * TLS still verifies the certificate against the original hostname (SNI / `servername` are derived from `host`).
 */
export function createPublicAddressLookup(): LookupFunction {
  return ((hostname: string, options: LookupOptions, callback: LookupCallback) => {
    dnsLookup(hostname, { ...options, all: true, verbatim: true }, (error, addresses) => {
      if (error) {
        callback(error, []);

        return;
      }

      const list = addresses as LookupAddress[];

      if (!isInternalWebhookHostAllowed()) {
        try {
          assertWebhookAddressesArePublic(list);
        } catch (validationError) {
          callback(validationError as NodeJS.ErrnoException, []);

          return;
        }
      }

      if (options.all) {
        callback(null, list);

        return;
      }

      const [first] = list;

      if (!first) {
        callback(Object.assign(new Error(`No address for ${hostname}`), { code: 'ENOTFOUND' }), []);

        return;
      }

      callback(null, first.address, first.family);
    });
  }) as unknown as LookupFunction;
}

/** Lookup that answers with addresses resolved before (checked once more), without asking a name server again. */
export function createFixedAddressLookup(addresses: readonly LookupAddress[]): LookupFunction {
  return ((hostname: string, options: LookupOptions, callback: LookupCallback) => {
    try {
      assertWebhookAddressesArePublic(addresses);
    } catch (error) {
      callback(error as NodeJS.ErrnoException, []);

      return;
    }

    const [first] = addresses;

    if (options.all) callback(null, [...addresses]);
    else callback(null, first?.address ?? '', first?.family);
  }) as unknown as LookupFunction;
}

/**
 * Sends one webhook request over `node:http(s)` with {@link createPublicAddressLookup} (DNS pinned to validated public
 * addresses), never following redirects, and reads at most `maxResponseBytes` of the response body.
 */
export function sendPinnedWebhookRequest(request: PinnedWebhookRequest): Promise<PinnedWebhookResponse> {
  const transport = request.url.protocol === 'https:' ? https : http;
  const headers: Record<string, string | number> = { ...request.headers };

  if (request.body !== undefined) {
    headers['Content-Length'] = Buffer.byteLength(request.body);
  }

  return new Promise<PinnedWebhookResponse>((resolve, reject) => {
    const req = transport.request(
      request.url,
      {
        method: request.method,
        headers,
        lookup: request.addresses ? createFixedAddressLookup(request.addresses) : createPublicAddressLookup(),
        signal: request.signal,
        // A fresh connection per delivery: a pooled socket could outlive the validated resolution.
        agent: false,
      },
      (res) => {
        const body = Readable.toWeb(res) as unknown as ReadableStream<Uint8Array>;

        readResponseTextWithLimit({ body }, request.maxResponseBytes)
          .then(({ text, truncated }) => resolve({ status: res.statusCode ?? 0, text, truncated }))
          .catch(reject);
      },
    );

    req.on('error', reject);

    if (request.body !== undefined) {
      req.write(request.body);
    }

    req.end();
  });
}
