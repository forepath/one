import { request } from 'node:https';
import { isIP } from 'node:net';
import type { PeerCertificate, TLSSocket } from 'node:tls';

import {
  decodeProbeChallenge,
  encodeProbeChallenge,
  NODE_AGENT_PROBE_HEADER,
  NODE_AGENT_PROBE_PATH,
  randomToken,
  safeEqual,
  signProbeChallenge,
  verifyProbeAnswer,
} from '@forepath/decabill/shared/util-node-agent-protocol';

const PROBE_TIMEOUT_MS = 10_000;
const MAX_BODY_BYTES = 4096;

export interface ProbeTarget {
  host: string;
  port: number;
  certificateFingerprint: string;
  /** The listener's self-signed certificate (PEM) the agent registered; the only trust anchor of the probe. */
  certificatePem: string;
  tenantId: string;
  nodeId: string;
  serverPrivateKeyPem: string;
  identityPublicKeys: Array<string | null | undefined>;
}

/** `sha256:<hex>` of a peer certificate as Node reports it (`AA:BB:…`). */
export function fingerprintFromPeer(fingerprint256: string | undefined): string | null {
  return fingerprint256 ? `sha256:${fingerprint256.replace(/:/g, '').toLowerCase()}` : null;
}

const CERTIFICATE_MISMATCH = 'Listener certificate does not match the registered certificate';
/** OpenSSL verification codes Node reports when the served certificate is not the registered one. */
const CERTIFICATE_MISMATCH_CODES = new Set([
  'ERR_NODE_AGENT_LISTENER_PIN',
  'DEPTH_ZERO_SELF_SIGNED_CERT',
  'SELF_SIGNED_CERT_IN_CHAIN',
  'UNABLE_TO_VERIFY_LEAF_SIGNATURE',
  'UNABLE_TO_GET_ISSUER_CERT_LOCALLY',
  'CERT_SIGNATURE_FAILURE',
]);

/**
 * Pins the peer to the registered certificate. Replaces the host name check: the listener certificate has a fixed
 * subject and no address, trust comes from the certificate itself (the only CA of the probe) and this fingerprint.
 */
export function checkPinnedListenerIdentity(expectedFingerprint: string) {
  return (_host: string, certificate: PeerCertificate): Error | undefined =>
    safeEqual(fingerprintFromPeer(certificate?.fingerprint256), expectedFingerprint)
      ? undefined
      : Object.assign(new Error(CERTIFICATE_MISMATCH), { code: 'ERR_NODE_AGENT_LISTENER_PIN' });
}

/** Reason for a failed probe request: certificate problems are named, everything else is "not reachable". */
export function probeErrorReason(error: unknown): string {
  const code = (error as { code?: unknown } | null)?.code;

  if (code === 'CERT_HAS_EXPIRED' || code === 'CERT_NOT_YET_VALID') return 'Listener certificate is not valid now';

  return typeof code === 'string' && CERTIFICATE_MISMATCH_CODES.has(code)
    ? CERTIFICATE_MISMATCH
    : 'Listener is not reachable';
}

/**
 * Probes the agent's TLS listener with full TLS validation: the certificate the agent registered over its
 * authenticated session is the only trust anchor (no public CA), its fingerprint is pinned, and the answer must be
 * signed with the node identity key. Only IP literals of the service are probed (no name resolution, no redirects).
 */
export async function probeNodeAgentListener(target: ProbeTarget): Promise<{ reachable: boolean; reason?: string }> {
  if (isIP(target.host) === 0 || !Number.isInteger(target.port) || target.port < 1 || target.port > 65535) {
    return { reachable: false, reason: 'No address or port known for the listener' };
  }

  const challenge = signProbeChallenge({
    tenantId: target.tenantId,
    nodeId: target.nodeId,
    serverPrivateKeyPem: target.serverPrivateKeyPem,
    nonce: randomToken(16),
  });

  return await new Promise((resolve) => {
    let settled = false;
    const finish = (result: { reachable: boolean; reason?: string }) => {
      if (settled) return;

      settled = true;
      resolve(result);
    };
    const req = request(
      {
        host: target.host,
        port: target.port,
        path: NODE_AGENT_PROBE_PATH,
        method: 'GET',
        agent: false,
        timeout: PROBE_TIMEOUT_MS,
        // The agent's self-signed certificate is the only CA; validation stays on.
        ca: target.certificatePem,
        checkServerIdentity: checkPinnedListenerIdentity(target.certificateFingerprint),
        minVersion: 'TLSv1.3',
        headers: { [NODE_AGENT_PROBE_HEADER]: encodeProbeChallenge(challenge) },
      },
      (res) => {
        const peer = fingerprintFromPeer((res.socket as TLSSocket).getPeerCertificate?.()?.fingerprint256);

        if (!safeEqual(peer, target.certificateFingerprint)) {
          res.destroy();
          finish({ reachable: false, reason: CERTIFICATE_MISMATCH });

          return;
        }

        const chunks: Buffer[] = [];
        let size = 0;

        res.on('data', (chunk: Buffer) => {
          size += chunk.length;

          if (size > MAX_BODY_BYTES) {
            res.destroy();
            finish({ reachable: false, reason: 'Listener answer too large' });

            return;
          }

          chunks.push(chunk);
        });
        res.on('end', () => {
          if (res.statusCode !== 200) {
            finish({ reachable: false, reason: `Listener answered HTTP ${res.statusCode}` });

            return;
          }

          let answer: unknown;

          try {
            answer = JSON.parse(Buffer.concat(chunks).toString('utf8'));
          } catch {
            finish({ reachable: false, reason: 'Listener answer is not valid' });

            return;
          }

          const decoded = decodeProbeChallenge(encodeProbeChallenge(challenge));
          const valid =
            !!decoded &&
            verifyProbeAnswer({
              answer,
              challenge: decoded,
              tenantId: target.tenantId,
              nodeId: target.nodeId,
              identityPublicKeys: target.identityPublicKeys,
            });

          finish(
            valid ? { reachable: true } : { reachable: false, reason: 'Listener answer is not signed by this node' },
          );
        });
      },
    );

    req.on('timeout', () => {
      req.destroy();
      finish({ reachable: false, reason: 'Listener did not answer in time' });
    });
    req.on('error', (error) => finish({ reachable: false, reason: probeErrorReason(error) }));
    req.end();
  });
}
