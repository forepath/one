import { execFileSync } from 'node:child_process';
import { mkdtemp } from 'node:fs/promises';
import { request } from 'node:https';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import {
  encodeProbeChallenge,
  generateSigningKeyPair,
  NODE_AGENT_PROBE_HEADER,
  randomToken,
  signProbeChallenge,
  verifyProbeAnswer,
} from '@forepath/decabill/shared/util-node-agent-protocol';

import {
  AgentListener,
  certificateFingerprint,
  handleListenerRequest,
  ProbeRateLimiter,
  storedCertificateAgeMs,
} from './agent-listener';

const NODE_ID = '11111111-2222-4333-8444-555555555555';
const server = generateSigningKeyPair();
const identityKeys = generateSigningKeyPair();
const identity = {
  tenantId: 'default',
  nodeId: NODE_ID,
  serverPublicKey: server.publicKey,
  identityPrivateKeyPem: identityKeys.privateKeyPem,
};

function challenge() {
  return signProbeChallenge({
    tenantId: 'default',
    nodeId: NODE_ID,
    serverPrivateKeyPem: server.privateKeyPem,
    nonce: randomToken(16),
  });
}

describe('handleListenerRequest', () => {
  it('answers a valid server-signed probe with an identity signature', () => {
    const c = challenge();
    const result = handleListenerRequest(
      { method: 'GET', url: '/v1/probe', headers: { [NODE_AGENT_PROBE_HEADER]: encodeProbeChallenge(c) } },
      identity,
    );

    expect(result.status).toBe(200);
    expect(
      verifyProbeAnswer({
        answer: JSON.parse(result.body as string),
        challenge: c,
        tenantId: 'default',
        nodeId: NODE_ID,
        identityPublicKeys: [identityKeys.publicKey],
      }),
    ).toBe(true);
  });

  it('answers 404 to everything else (no information for scanners)', () => {
    const forged = signProbeChallenge({
      tenantId: 'default',
      nodeId: NODE_ID,
      serverPrivateKeyPem: generateSigningKeyPair().privateKeyPem,
      nonce: randomToken(16),
    });

    expect(handleListenerRequest({ method: 'GET', url: '/', headers: {} }, identity)).toEqual({ status: 404 });
    expect(handleListenerRequest({ method: 'POST', url: '/v1/probe', headers: {} }, identity)).toEqual({ status: 404 });
    expect(handleListenerRequest({ method: 'GET', url: '/v1/probe', headers: {} }, identity)).toEqual({ status: 404 });
    expect(
      handleListenerRequest(
        { method: 'GET', url: '/v1/probe', headers: { [NODE_AGENT_PROBE_HEADER]: encodeProbeChallenge(forged) } },
        identity,
      ),
    ).toEqual({ status: 404 });
  });

  it('rate limits per address', () => {
    const limiter = new ProbeRateLimiter(2);

    expect(limiter.allow('a', 0)).toBe(true);
    expect(limiter.allow('a', 1)).toBe(true);
    expect(limiter.allow('a', 2)).toBe(false);
    expect(limiter.allow('b', 2)).toBe(true);
    expect(limiter.allow('a', 60_001)).toBe(true);
  });
});

const hasOpenssl = (() => {
  try {
    execFileSync('openssl', ['version']);

    return true;
  } catch {
    return false;
  }
})();

(hasOpenssl ? describe : describe.skip)('AgentListener (openssl)', () => {
  it('serves TLS with a self-signed certificate whose fingerprint matches the registered one', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'listener-'));
    const listener = new AgentListener({ port: 0, certDir: dir }, () => identity);
    // port 0: pick a free port, read it back from the server for the request.
    const info = await listener.start();

    expect(info.certificateFingerprint).toMatch(/^sha256:[0-9a-f]{64}$/);
    expect(certificateFingerprint(info.certificatePem)).toBe(info.certificateFingerprint);

    const port = (listener as unknown as { server: { address(): { port: number } } }).server.address().port;
    const c = challenge();
    const { status, fingerprint } = await new Promise<{ status: number; fingerprint: string }>((resolve, reject) => {
      const req = request(
        {
          host: '127.0.0.1',
          port,
          path: '/v1/probe',
          method: 'GET',
          headers: { [NODE_AGENT_PROBE_HEADER]: encodeProbeChallenge(c) },
          // Like Decabill's probe: the registered certificate is the only CA, the host name check is the pin.
          ca: info.certificatePem,
          checkServerIdentity: () => undefined,
        },
        (res) => {
          const cert = (
            res.socket as unknown as { getPeerCertificate(): { fingerprint256: string } }
          ).getPeerCertificate();

          res.resume();
          resolve({
            status: res.statusCode ?? 0,
            fingerprint: `sha256:${cert.fingerprint256.replace(/:/g, '').toLowerCase()}`,
          });
        },
      );

      req.on('error', reject);
      req.end();
    });

    expect(status).toBe(200);
    expect(fingerprint).toBe(info.certificateFingerprint);

    const renewed = await listener.start(true);

    expect(renewed.certificateFingerprint).not.toBe(info.certificateFingerprint);
    await listener.stop();

    // A restart keeps the stored certificate while it is young.
    const restarted = new AgentListener({ port: 0, certDir: dir }, () => identity);

    expect((await restarted.start()).certificateFingerprint).toBe(renewed.certificateFingerprint);
    await restarted.stop();
  });

  it('dates stored certificates by their own notBefore and refuses a foreign key', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'listener-'));
    const make = (name: string) =>
      execFileSync('openssl', [
        'req',
        '-x509',
        '-newkey',
        'ed25519',
        '-nodes',
        '-keyout',
        join(dir, `${name}.key`),
        '-out',
        join(dir, `${name}.crt`),
        '-days',
        '1',
        '-subj',
        '/CN=x',
      ]);

    make('a');
    make('b');
    const read = (file: string) => execFileSync('cat', [join(dir, file)]).toString();
    const age = storedCertificateAgeMs(read('a.crt'), read('a.key'));

    expect(age).not.toBeNull();
    expect(age as number).toBeLessThan(5 * 60_000);
    expect(storedCertificateAgeMs(read('a.crt'), read('b.key'))).toBeNull();
    expect(storedCertificateAgeMs('garbage', read('a.key'))).toBeNull();
  });

  it('fingerprints certificates in the key fingerprint format', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'listener-'));

    execFileSync('openssl', [
      'req',
      '-x509',
      '-newkey',
      'ed25519',
      '-nodes',
      '-keyout',
      join(dir, 'k'),
      '-out',
      join(dir, 'c'),
      '-days',
      '1',
      '-subj',
      '/CN=x',
    ]);
    const pem = execFileSync('cat', [join(dir, 'c')]).toString();

    expect(certificateFingerprint(pem)).toMatch(/^sha256:[0-9a-f]{64}$/);
  });
});
