import { execFile } from 'node:child_process';
import { createPrivateKey, X509Certificate } from 'node:crypto';
import { mkdir, readFile, rm } from 'node:fs/promises';
import { createServer, type Server } from 'node:https';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { join } from 'node:path';
import { promisify } from 'node:util';

import {
  answerProbe,
  decodeProbeChallenge,
  listenerCertificateFingerprint,
  NODE_AGENT_PROBE_HEADER,
  NODE_AGENT_PROBE_PATH,
  verifyProbeChallenge,
  type ListenerInfo,
} from '@forepath/decabill/shared/util-node-agent-protocol';

const execFileAsync = promisify(execFile);

/** Certificates are renewed (and re-registered) well before they expire. */
export const LISTENER_CERT_VALID_DAYS = 90;
export const LISTENER_CERT_RENEW_AFTER_MS = 30 * 86_400_000;
const PROBE_LIMIT_PER_MINUTE = 30;

export interface ListenerIdentity {
  tenantId: string;
  nodeId: string;
  serverPublicKey: string;
  identityPrivateKeyPem: string;
}

/** `sha256:<hex>` of the certificate DER (same format as key fingerprints). */
export function certificateFingerprint(certPem: string): string {
  const fingerprint = listenerCertificateFingerprint(certPem);

  if (!fingerprint) throw new Error('The listener certificate is not a single PEM certificate');

  return fingerprint;
}

/**
 * Age of the stored certificate, taken from the certificate itself (notBefore), so it is decided on the same bytes
 * that are served (no separate stat of the file). Null when the certificate is unusable or does not belong to the key.
 */
export function storedCertificateAgeMs(certPem: string, keyPem: string, now = Date.now()): number | null {
  try {
    const certificate = new X509Certificate(certPem);

    if (!certificate.checkPrivateKey(createPrivateKey(keyPem))) return null;

    const issuedAt = Date.parse(certificate.validFrom);

    return Number.isFinite(issuedAt) ? now - issuedAt : null;
  } catch {
    return null;
  }
}

/**
 * Handles one request on the listener. Only a probe with a fresh challenge signed by the tenant server key gets an
 * answer; everything else gets an empty 404, so the port reveals nothing to scanners.
 */
export function handleListenerRequest(
  req: Pick<IncomingMessage, 'method' | 'url' | 'headers'>,
  identity: ListenerIdentity,
  now = Date.now(),
): { status: number; body?: string } {
  const path = (req.url ?? '').split('?')[0];

  if (req.method !== 'GET' || path !== NODE_AGENT_PROBE_PATH) {
    return { status: 404 };
  }

  const header = req.headers[NODE_AGENT_PROBE_HEADER];
  const challenge = decodeProbeChallenge(Array.isArray(header) ? header[0] : header);

  if (
    !challenge ||
    !verifyProbeChallenge({
      challenge,
      tenantId: identity.tenantId,
      nodeId: identity.nodeId,
      serverPublicKey: identity.serverPublicKey,
      now,
    })
  ) {
    return { status: 404 };
  }

  return {
    status: 200,
    body: JSON.stringify(
      answerProbe({
        challenge,
        tenantId: identity.tenantId,
        nodeId: identity.nodeId,
        identityPrivateKeyPem: identity.identityPrivateKeyPem,
      }),
    ),
  };
}

/** Fixed-window limiter per remote address (signature checks cost CPU). */
export class ProbeRateLimiter {
  private readonly windows = new Map<string, { start: number; count: number }>();

  constructor(private readonly limit = PROBE_LIMIT_PER_MINUTE) {}

  allow(address: string, now = Date.now()): boolean {
    const current = this.windows.get(address);

    if (!current || now - current.start >= 60_000) {
      if (this.windows.size > 10_000) this.windows.clear();
      this.windows.set(address, { start: now, count: 1 });

      return true;
    }

    current.count += 1;

    return current.count <= this.limit;
  }
}

/** Creates a fresh self-signed Ed25519 certificate (openssl) with a fixed subject. */
export async function generateListenerCertificate(dir: string): Promise<{ certPem: string; keyPem: string }> {
  await mkdir(dir, { recursive: true, mode: 0o700 });
  const keyFile = join(dir, 'listener.key');
  const certFile = join(dir, 'listener.crt');
  // Fixed subject: the certificate must not reveal the service hostname to scanners (trust comes from the pinned
  // fingerprint, not from the name).
  const cn = 'decabill-node-agent';

  await rm(`${keyFile}.new`, { force: true });
  await execFileAsync('openssl', [
    'req',
    '-x509',
    '-newkey',
    'ed25519',
    '-nodes',
    '-keyout',
    keyFile,
    '-out',
    certFile,
    '-days',
    String(LISTENER_CERT_VALID_DAYS),
    '-subj',
    `/CN=${cn}`,
  ]);

  return { certPem: await readFile(certFile, 'utf8'), keyPem: await readFile(keyFile, 'utf8') };
}

/**
 * The agent's own TLS listener (default port 17443). It does not use a public CA: Decabill pins the certificate
 * fingerprint the agent registers over its authenticated, end-to-end encrypted session, and the certificate is renewed
 * every 30 days and on every identity key rotation.
 */
export class AgentListener {
  private server: Server | null = null;
  private info: ListenerInfo | null = null;
  private readonly limiter = new ProbeRateLimiter();

  constructor(
    private readonly options: { port: number; certDir: string },
    private readonly identity: () => ListenerIdentity | null,
  ) {}

  get current(): ListenerInfo | null {
    return this.info;
  }

  /** Ensures a valid certificate (renewing when old or forced) and a listening server. Returns the listener info. */
  async start(forceRenew = false): Promise<ListenerInfo> {
    const material = await this.loadOrCreateCertificate(forceRenew);

    if (this.server) {
      this.server.setSecureContext({ cert: material.certPem, key: material.keyPem });
    } else {
      this.server = createServer(
        { cert: material.certPem, key: material.keyPem, minVersion: 'TLSv1.3', requestTimeout: 10_000 },
        (req, res) => this.respond(req, res),
      );
      this.server.headersTimeout = 5_000;
      await new Promise<void>((resolve, reject) => {
        this.server?.once('error', reject);
        this.server?.listen(this.options.port, () => resolve());
      });
    }

    this.info = {
      port: this.options.port,
      certificateFingerprint: certificateFingerprint(material.certPem),
      certificatePem: material.certPem,
    };

    return this.info;
  }

  async stop(): Promise<void> {
    const server = this.server;

    this.server = null;

    if (server) await new Promise<void>((resolve) => server.close(() => resolve()));
  }

  private respond(req: IncomingMessage, res: ServerResponse): void {
    const identity = this.identity();
    const address = req.socket.remoteAddress ?? 'unknown';
    const result = identity && this.limiter.allow(address) ? handleListenerRequest(req, identity) : { status: 404 };

    res.writeHead(result.status, {
      'cache-control': 'no-store',
      ...(result.body ? { 'content-type': 'application/json' } : {}),
    });
    res.end(result.body ?? '');
  }

  private async loadOrCreateCertificate(forceRenew: boolean): Promise<{ certPem: string; keyPem: string }> {
    const certFile = join(this.options.certDir, 'listener.crt');
    const keyFile = join(this.options.certDir, 'listener.key');

    if (!forceRenew) {
      try {
        const certPem = await readFile(certFile, 'utf8');
        const keyPem = await readFile(keyFile, 'utf8');
        const age = storedCertificateAgeMs(certPem, keyPem);

        if (age !== null && age < LISTENER_CERT_RENEW_AFTER_MS) {
          return { certPem, keyPem };
        }
      } catch {
        // No certificate yet.
      }
    }

    return await generateListenerCertificate(this.options.certDir);
  }
}
