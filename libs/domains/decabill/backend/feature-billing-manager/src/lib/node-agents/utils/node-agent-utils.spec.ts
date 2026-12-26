import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { createServer } from 'node:https';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import {
  answerProbe,
  decodeProbeChallenge,
  generateSigningKeyPair,
  NODE_AGENT_PROBE_HEADER,
} from '@forepath/decabill/shared/util-node-agent-protocol';

import {
  isNodeAgentDeliveryEnabled,
  nodeAgentEnrollmentTtlMinutes,
  nodeAgentListenPort,
  resolveNodeAgentSocketUrl,
} from '../node-agent.settings';

import {
  buildNodeAgentInstallerScript,
  NODE_AGENT_NODE_SHA256,
  NODE_AGENT_NODE_VERSION,
} from './node-agent-installer.utils';
import { nodeAgentChartsFromSamples } from './node-agent-metrics.utils';
import {
  checkPinnedListenerIdentity,
  fingerprintFromPeer,
  probeErrorReason,
  probeNodeAgentListener,
} from './node-agent-probe.utils';

const params = {
  apiBaseUrl: 'https://billing.example.com/api',
  socketUrl: 'https://billing.example.com/socket/node-agents',
  tenantId: 'default',
  nodeId: '11111111-2222-4333-8444-555555555555',
  enrollmentToken: 'T'.repeat(43),
  serverKeyFingerprint: `sha256:${'c'.repeat(64)}`,
  serverPublicKey: 'K'.repeat(43),
  bundleSha256: 'd'.repeat(64),
  listenPort: 17443,
};

describe('buildNodeAgentInstallerScript', () => {
  const script = buildNodeAgentInstallerScript(params);

  it('pins Node.js and the agent bundle by checksum', () => {
    expect(script).toContain(`node-v${NODE_AGENT_NODE_VERSION}-linux-$NODE_ARCH.tar.xz`);
    expect(script).toContain(NODE_AGENT_NODE_SHA256.x64);
    expect(script).toContain(NODE_AGENT_NODE_SHA256.arm64);
    expect(script).toContain(`'${'d'.repeat(64)}  '"$WORK_DIR/agent.cjs" | sha256sum -c --status`);
    expect(script).toContain("--proto '=https'");
  });

  it('writes the token only into the private config file, never into URLs or the unit', () => {
    const tokenLines = script.split('\n').filter((line) => line.includes(params.enrollmentToken));

    expect(tokenLines).toEqual([`  "enrollmentToken": "${params.enrollmentToken}",`]);
    expect(script).toContain('chmod 600');
    expect(script).toContain('RestartPreventExitStatus=78');
  });

  it('installs libatomic for the Node.js binaries and fails early when the runtime cannot start', () => {
    expect(script).toContain('libatomic1');
    expect(script).toMatch(/node" --version 2>&1\)" != "v26\.13\.1" \]/);
    expect(script.indexOf('retry() {')).toBeLessThan(script.indexOf('retry apt-get'));
  });

  it('gives the agent its node id and the server key to pin', () => {
    expect(script).toContain(`"nodeId": "${params.nodeId}",`);
    expect(script).toContain(`"serverPublicKey": "${params.serverPublicKey}",`);
  });

  it('is valid bash', () => {
    expect(() => execFileSync('bash', ['-n'], { input: script })).not.toThrow();
  });

  it('refuses invalid bundle checksums', () => {
    expect(() => buildNodeAgentInstallerScript({ ...params, bundleSha256: 'x; rm -rf /' })).toThrow();
  });
});

describe('node agent settings', () => {
  it('is on by default, can be turned off and clamps values', () => {
    expect(isNodeAgentDeliveryEnabled({})).toBe(true);
    expect(isNodeAgentDeliveryEnabled({ BILLING_NODE_AGENT_DELIVERY: 'false' })).toBe(false);
    expect(isNodeAgentDeliveryEnabled({ BILLING_NODE_AGENT_DELIVERY: 'true' })).toBe(true);
    expect(nodeAgentEnrollmentTtlMinutes({ BILLING_NODE_AGENT_ENROLLMENT_TTL_MINUTES: '1' })).toBe(10);
    expect(nodeAgentListenPort({})).toBe(17443);
    expect(nodeAgentListenPort({ BILLING_NODE_AGENT_LISTEN_PORT: '80' })).toBe(1024);
  });

  it('derives the socket URL from the public API origin unless an https override is set', () => {
    expect(resolveNodeAgentSocketUrl('https://b.example/api', {})).toBe('https://b.example/socket/node-agents');
    expect(
      resolveNodeAgentSocketUrl('https://b.example/api', { BILLING_NODE_AGENT_SOCKET_URL: 'https://ws.example/x/' }),
    ).toBe('https://ws.example/x');
    expect(
      resolveNodeAgentSocketUrl('https://b.example/api', { BILLING_NODE_AGENT_SOCKET_URL: 'http://ws.example' }),
    ).toBe('https://b.example/socket/node-agents');
  });
});

describe('nodeAgentChartsFromSamples', () => {
  it('builds standard charts and network rates, skipping counter resets', () => {
    const at = (s: number) => new Date(s * 1000);
    const charts = nodeAgentChartsFromSamples([
      { collectedAt: at(0), metrics: { at: 0, cpuPercent: 10, networkRxBytes: 1000, networkTxBytes: 0 } },
      { collectedAt: at(10), metrics: { at: 0, cpuPercent: 20, networkRxBytes: 2000, networkTxBytes: 100 } },
      { collectedAt: at(20), metrics: { at: 0, networkRxBytes: 5, networkTxBytes: 5 } },
    ]);

    expect(charts.map((c) => c.key)).toEqual(['cpu', 'network']);
    expect(charts[0].series[0].points).toEqual([
      [0, 10],
      [10_000, 20],
    ]);
    expect(charts[1].series.find((s) => s.key === 'rx')?.points).toEqual([[10_000, 100]]);
  });

  it('returns no charts without samples', () => {
    const charts = nodeAgentChartsFromSamples([]);

    // Every chart that will come, without points.
    expect(charts.map((c) => c.key)).toEqual(['cpu', 'memory', 'disk', 'load', 'network']);
    expect(charts.flatMap((c) => c.series).every((s) => s.points.length === 0)).toBe(true);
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

(hasOpenssl ? describe : describe.skip)('probeNodeAgentListener', () => {
  const NODE_ID = '11111111-2222-4333-8444-555555555555';
  const server = generateSigningKeyPair();
  const identity = generateSigningKeyPair();
  const dir = mkdtempSync(join(tmpdir(), 'probe-'));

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
    '/CN=n',
  ]);
  const cert = readFileSync(join(dir, 'c'), 'utf8');
  const key = readFileSync(join(dir, 'k'), 'utf8');
  const fingerprint = `sha256:${execFileSync('openssl', [
    'x509',
    '-noout',
    '-fingerprint',
    '-sha256',
    '-in',
    join(dir, 'c'),
  ])
    .toString()
    .split('=')[1]
    .trim()
    .replace(/:/g, '')
    .toLowerCase()}`;

  async function withListener(answerWith: string, run: (port: number) => Promise<void>) {
    const listener = createServer({ cert, key }, (req, res) => {
      const challenge = decodeProbeChallenge(req.headers[NODE_AGENT_PROBE_HEADER] as string);
      const signer = answerWith === 'identity' ? identity : generateSigningKeyPair();

      res.end(
        JSON.stringify(
          answerProbe({
            challenge: challenge!,
            tenantId: 't',
            nodeId: NODE_ID,
            identityPrivateKeyPem: signer.privateKeyPem,
          }),
        ),
      );
    });

    await new Promise<void>((resolve) => listener.listen(0, '127.0.0.1', () => resolve()));

    try {
      await run((listener.address() as { port: number }).port);
    } finally {
      listener.close();
    }
  }

  const target = (port: number, certificateFingerprint = fingerprint, certificatePem = cert) => ({
    host: '127.0.0.1',
    port,
    certificateFingerprint,
    certificatePem,
    tenantId: 't',
    nodeId: NODE_ID,
    serverPrivateKeyPem: server.privateKeyPem,
    identityPublicKeys: [identity.publicKey],
  });

  it('accepts the pinned certificate with an answer signed by the node', async () => {
    await withListener('identity', async (port) => {
      expect(await probeNodeAgentListener(target(port))).toEqual({ reachable: true });
    });
  });

  it('rejects another certificate or a foreign signature', async () => {
    const otherDir = mkdtempSync(join(tmpdir(), 'probe-other-'));

    execFileSync('openssl', [
      'req',
      '-x509',
      '-newkey',
      'ed25519',
      '-nodes',
      '-keyout',
      join(otherDir, 'k'),
      '-out',
      join(otherDir, 'c'),
      '-days',
      '1',
      '-subj',
      '/CN=n',
    ]);
    const otherCert = readFileSync(join(otherDir, 'c'), 'utf8');

    await withListener('identity', async (port) => {
      // Right certificate as trust anchor, wrong pin.
      expect(await probeNodeAgentListener(target(port, `sha256:${'0'.repeat(64)}`))).toEqual({
        reachable: false,
        reason: 'Listener certificate does not match the registered certificate',
      });
      // The served certificate is not the registered one: TLS validation itself fails.
      expect(await probeNodeAgentListener(target(port, fingerprint, otherCert))).toEqual({
        reachable: false,
        reason: 'Listener certificate does not match the registered certificate',
      });
    });
    await withListener('other', async (port) => {
      expect(await probeNodeAgentListener(target(port))).toMatchObject({
        reachable: false,
        reason: expect.stringMatching(/signed/),
      });
    });
  });

  it('refuses host names and invalid ports', async () => {
    expect((await probeNodeAgentListener({ ...target(17443), host: 'example.com' })).reachable).toBe(false);
    expect((await probeNodeAgentListener({ ...target(0) })).reachable).toBe(false);
    expect(fingerprintFromPeer(undefined)).toBeNull();
  });

  it('names certificate failures and keeps everything else as unreachable', () => {
    expect(probeErrorReason({ code: 'CERT_HAS_EXPIRED' })).toBe('Listener certificate is not valid now');
    expect(probeErrorReason({ code: 'DEPTH_ZERO_SELF_SIGNED_CERT' })).toBe(
      'Listener certificate does not match the registered certificate',
    );
    expect(probeErrorReason({ code: 'ECONNREFUSED' })).toBe('Listener is not reachable');
    expect(probeErrorReason(null)).toBe('Listener is not reachable');
  });

  it('pins the peer certificate instead of the host name', () => {
    const check = checkPinnedListenerIdentity(fingerprint);
    const colonHex = fingerprint.slice('sha256:'.length).toUpperCase().match(/.{2}/g)!.join(':');

    expect(check('127.0.0.1', { fingerprint256: colonHex } as never)).toBeUndefined();
    expect(check('127.0.0.1', { fingerprint256: 'AA:BB' } as never)).toBeInstanceOf(Error);
  });
});
