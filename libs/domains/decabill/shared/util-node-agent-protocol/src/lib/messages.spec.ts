import { generateSigningKeyPair, listenerCertificateFingerprint, randomToken, signTranscript } from './crypto';
import { buildEnrollmentRequest, rotationTranscript, verifyEnrollmentRequest } from './enrollment';
import { parseAgentMessage, parseHostMetrics, parseServerMessage } from './messages';
import {
  answerProbe,
  decodeProbeChallenge,
  encodeProbeChallenge,
  signProbeChallenge,
  verifyProbeAnswer,
  verifyProbeChallenge,
} from './probe';

const ID = '11111111-2222-4333-8444-555555555555';
/** Self-signed Ed25519 test certificate (validity is not checked by the parser). */
const TEST_CERTIFICATE = [
  '-----BEGIN CERTIFICATE-----',
  'MIIBWzCCAQ2gAwIBAgIUWiOitfIIi7qG9oOeJGb9qUtgZTEwBQYDK2VwMCMxITAf',
  'BgNVBAMMGGRlY2FiaWxsLW5vZGUtYWdlbnQtdGVzdDAeFw0yNjEyMTUwNjI5NTBa',
  'Fw0yNjEyMTYwNjI5NTBaMCMxITAfBgNVBAMMGGRlY2FiaWxsLW5vZGUtYWdlbnQt',
  'dGVzdDAqMAUGAytlcAMhACTvrH3YSxOz0YmJmlrWB+cRzOVl51EzbMvNAk+8b8fa',
  'o1MwUTAdBgNVHQ4EFgQUyT9pLXwigxGNq9U6KbNoPCWAhWMwHwYDVR0jBBgwFoAU',
  'yT9pLXwigxGNq9U6KbNoPCWAhWMwDwYDVR0TAQH/BAUwAwEB/zAFBgMrZXADQQBN',
  'TSo5QfaC88/Pl4/mW4mRXgy3mMmPsDvAS3xmGVt93Z6kP/9MaVa/mLk9wTk+V3Vc',
  '0OGT1mtz6NBf97faz/IH',
  '-----END CERTIFICATE-----',
].join('\n');
const TEST_CERTIFICATE_FINGERPRINT = 'sha256:3962420a7c5224f86cf486df2f821bb954396320fa21e749fb4cf8683b81a381';

describe('parseAgentMessage', () => {
  it('accepts protocol messages and drops unknown fields', () => {
    expect(
      parseAgentMessage({ t: 'hello', agentVersion: '6.2.0', protocolVersion: 1, facts: { hostname: 'h', evil: 1 } }),
    ).toEqual({
      t: 'hello',
      agentVersion: '6.2.0',
      protocolVersion: 1,
      facts: {
        hostname: 'h',
        os: undefined,
        kernel: undefined,
        arch: undefined,
        cpus: undefined,
        nodeVersion: undefined,
      },
      listener: undefined,
    });
    expect(parseAgentMessage({ t: 'action.started', id: ID })).toEqual({ t: 'action.started', id: ID });
  });

  it('rejects unknown types and malformed values', () => {
    expect(parseAgentMessage({ t: 'shell', cmd: 'rm -rf /' })).toBeNull();
    expect(parseAgentMessage({ t: 'hello', agentVersion: '../../x', protocolVersion: 1 })).toBeNull();
    expect(parseAgentMessage({ t: 'action.result', id: 'nope' })).toBeNull();
    expect(parseAgentMessage({ t: 'rotate.request', publicKey: 'x', signature: 'y' })).toBeNull();
    expect(parseAgentMessage(null)).toBeNull();
    expect(parseAgentMessage([])).toBeNull();
  });

  it('normalizes action results', () => {
    expect(parseAgentMessage({ t: 'action.result', id: ID, exitCode: 'x', stdout: 1, durationMs: -1 })).toEqual({
      t: 'action.result',
      id: ID,
      exitCode: null,
      stdout: '',
      stderr: '',
      truncated: false,
      durationMs: 0,
      error: undefined,
    });
  });

  it('accepts listener info only with a valid port and the certificate its fingerprint names', () => {
    const fp = TEST_CERTIFICATE_FINGERPRINT;
    const listener = { port: 17443, certificateFingerprint: fp, certificatePem: TEST_CERTIFICATE };

    expect(parseAgentMessage({ t: 'listener.update', listener })).toEqual({ t: 'listener.update', listener });
    expect(parseAgentMessage({ t: 'listener.update', listener: { ...listener, port: 70000 } })).toBeNull();
    expect(
      parseAgentMessage({ t: 'listener.update', listener: { ...listener, certificateFingerprint: 'md5:x' } }),
    ).toBeNull();
    // Without the certificate, or with a certificate the fingerprint does not name.
    expect(
      parseAgentMessage({ t: 'listener.update', listener: { port: 17443, certificateFingerprint: fp } }),
    ).toBeNull();
    expect(
      parseAgentMessage({
        t: 'listener.update',
        listener: { ...listener, certificateFingerprint: `sha256:${'a'.repeat(64)}` },
      }),
    ).toBeNull();
    expect(
      parseAgentMessage({ t: 'listener.update', listener: { ...listener, certificatePem: 'not a certificate' } }),
    ).toBeNull();
  });

  it('fingerprints only a single bounded PEM certificate', () => {
    expect(listenerCertificateFingerprint(TEST_CERTIFICATE)).toBe(TEST_CERTIFICATE_FINGERPRINT);
    expect(listenerCertificateFingerprint(`${TEST_CERTIFICATE}\n${TEST_CERTIFICATE}`)).toBeNull();
    expect(listenerCertificateFingerprint('x'.repeat(10_000))).toBeNull();
    expect(listenerCertificateFingerprint(42)).toBeNull();
  });

  it('clamps host metrics', () => {
    expect(parseHostMetrics({ at: 1, cpuPercent: 150, memoryUsedBytes: 10, load1: -1 })).toMatchObject({
      at: 1,
      cpuPercent: undefined,
      memoryUsedBytes: 10,
      load1: undefined,
    });
    expect(parseHostMetrics({ cpuPercent: 1 })).toBeUndefined();
  });
});

describe('parseServerMessage', () => {
  it('accepts exec and update actions within limits', () => {
    expect(
      parseServerMessage({
        t: 'action',
        id: ID,
        kind: 'exec',
        timeoutMs: 5000,
        payload: { mode: 'command', script: 'true' },
      }),
    ).toMatchObject({ kind: 'exec', payload: { mode: 'command', script: 'true' } });
    expect(
      parseServerMessage({
        t: 'action',
        id: ID,
        kind: 'agent.update',
        timeoutMs: 60_000,
        payload: { version: '6.2.0', sha256: 'a'.repeat(64) },
      }),
    ).toMatchObject({ kind: 'agent.update' });
  });

  it('refuses unknown kinds, modes and out-of-range timeouts', () => {
    const base = { t: 'action', id: ID, timeoutMs: 5000 };

    expect(parseServerMessage({ ...base, kind: 'download', payload: { url: 'http://x' } })).toBeNull();
    expect(parseServerMessage({ ...base, kind: 'exec', payload: { mode: 'eval', script: 'x' } })).toBeNull();
    expect(parseServerMessage({ ...base, kind: 'exec', payload: { mode: 'command', script: '' } })).toBeNull();
    expect(
      parseServerMessage({ ...base, kind: 'exec', timeoutMs: 1e9, payload: { mode: 'command', script: 'x' } }),
    ).toBeNull();
    expect(parseServerMessage({ ...base, kind: 'agent.update', payload: { version: '1', sha256: 'zz' } })).toBeNull();
  });

  it('parses welcome with bounded timings', () => {
    expect(
      parseServerMessage({
        t: 'welcome',
        nodeId: ID,
        serverTime: 1,
        heartbeatSeconds: 30,
        metricsSeconds: 300,
        rotateAfterSeconds: 86_400,
      }),
    ).toMatchObject({ t: 'welcome' });
    expect(
      parseServerMessage({
        t: 'welcome',
        nodeId: ID,
        serverTime: 1,
        heartbeatSeconds: 1,
        metricsSeconds: 300,
        rotateAfterSeconds: 86_400,
      }),
    ).toBeNull();
  });
});

describe('enrollment', () => {
  it('verifies proof of possession bound to tenant and key', () => {
    const keys = generateSigningKeyPair();
    const request = buildEnrollmentRequest({
      tenantId: 'default',
      identityPublicKey: keys.publicKey,
      identityPrivateKeyPem: keys.privateKeyPem,
      agentVersion: '6.2.0',
      protocolVersion: 1,
    });

    expect(verifyEnrollmentRequest(request, 'default')).toEqual(request);
    expect(verifyEnrollmentRequest(request, 'other-tenant')).toBeNull();
    expect(
      verifyEnrollmentRequest({ ...request, identityPublicKey: generateSigningKeyPair().publicKey }, 'default'),
    ).toBeNull();
    expect(verifyEnrollmentRequest({ ...request, ts: Date.now() - 3_600_000 }, 'default')).toBeNull();
    expect(verifyEnrollmentRequest('x', 'default')).toBeNull();
  });

  it('builds distinct rotation transcripts per node and key', () => {
    const a = rotationTranscript('t', ID, 'k1');
    const b = rotationTranscript('t', ID, 'k2');

    expect(a.equals(b)).toBe(false);
    expect(signTranscript(generateSigningKeyPair().privateKeyPem, a)).toMatch(/^[A-Za-z0-9_-]{86}$/);
  });
});

describe('listener probe', () => {
  it('round-trips a signed challenge and answer', () => {
    const server = generateSigningKeyPair();
    const identity = generateSigningKeyPair();
    const challenge = signProbeChallenge({
      tenantId: 't',
      nodeId: ID,
      serverPrivateKeyPem: server.privateKeyPem,
      nonce: randomToken(16),
    });
    const decoded = decodeProbeChallenge(encodeProbeChallenge(challenge));

    expect(decoded).toEqual(challenge);
    expect(verifyProbeChallenge({ challenge, tenantId: 't', nodeId: ID, serverPublicKey: server.publicKey })).toBe(
      true,
    );
    expect(verifyProbeChallenge({ challenge, tenantId: 't', nodeId: ID, serverPublicKey: identity.publicKey })).toBe(
      false,
    );

    const answer = answerProbe({ challenge, tenantId: 't', nodeId: ID, identityPrivateKeyPem: identity.privateKeyPem });

    expect(
      verifyProbeAnswer({ answer, challenge, tenantId: 't', nodeId: ID, identityPublicKeys: [identity.publicKey] }),
    ).toBe(true);
    expect(
      verifyProbeAnswer({ answer, challenge, tenantId: 't', nodeId: ID, identityPublicKeys: [server.publicKey] }),
    ).toBe(false);
    expect(
      verifyProbeAnswer({
        answer: { ...answer, nonce: 'x'.repeat(22) },
        challenge,
        tenantId: 't',
        nodeId: ID,
        identityPublicKeys: [identity.publicKey],
      }),
    ).toBe(false);
  });

  it('rejects stale and malformed challenges', () => {
    const server = generateSigningKeyPair();
    const stale = signProbeChallenge({
      tenantId: 't',
      nodeId: ID,
      serverPrivateKeyPem: server.privateKeyPem,
      nonce: randomToken(16),
      now: Date.now() - 600_000,
    });

    expect(
      verifyProbeChallenge({ challenge: stale, tenantId: 't', nodeId: ID, serverPublicKey: server.publicKey }),
    ).toBe(false);
    expect(decodeProbeChallenge('1.2')).toBeNull();
    expect(decodeProbeChallenge('a.b.c.d')).toBeNull();
    expect(decodeProbeChallenge(undefined)).toBeNull();
  });
});
