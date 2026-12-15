import {
  acceptSession,
  FrameCipher,
  generateEphemeralKeyPair,
  generateSigningKeyPair,
  parseAgentMessage,
  parseConnectAuth,
  publicKeyFromPrivatePem,
  randomToken,
  rotationTranscript,
  verifyConnectAuth,
  verifyTranscript,
  type AgentConnectAuth,
  type AgentMessage,
  type EncryptedFrame,
} from '@forepath/decabill/shared/util-node-agent-protocol';

import { ActionRunner } from '../actions/action-runner';
import type { AgentConfig } from '../config/agent-config';
import type { AgentState } from '../config/agent-state';

import { AGENT_EXIT_NO_RESTART, AgentConnection } from './agent-connection';

/** Self-signed Ed25519 test certificate (the parser checks that the fingerprint names it, not its validity). */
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

const NODE_ID = '11111111-2222-4333-8444-555555555555';
const ACTION_ID = '99999999-2222-4333-8444-555555555555';

class FakeSocket {
  handlers = new Map<string, (arg: unknown) => void>();
  emitted: EncryptedFrame[] = [];
  connected = true;
  connects = 0;
  disconnects = 0;

  on(event: string, handler: (arg: unknown) => void) {
    this.handlers.set(event, handler);

    return this;
  }

  emit(event: string, frame: EncryptedFrame) {
    if (event === 'frame') this.emitted.push(frame);

    return this;
  }

  connect() {
    this.connects += 1;

    return this;
  }

  disconnect() {
    this.disconnects += 1;

    return this;
  }

  removeAllListeners() {
    return this;
  }
}

function setup(overrides: Partial<AgentState> = {}) {
  const server = generateSigningKeyPair();
  const identity = generateSigningKeyPair();
  let state: AgentState = {
    nodeId: NODE_ID,
    tenantId: 'default',
    serverPublicKey: server.publicKey,
    identityPrivateKeyPem: identity.privateKeyPem,
    identityCreatedAt: Date.now(),
    ...overrides,
  };
  const socket = new FakeSocket();
  const exit = jest.fn();
  const executor = jest.fn(async () => ({ exitCode: 0, stdout: 'done', stderr: '', truncated: false, durationMs: 5 }));
  let capturedAuthFn: ((cb: (auth: AgentConnectAuth) => void) => void) | undefined;
  const connection = new AgentConnection({
    config: { tenantId: 'default', socketUrl: 'https://b.example/socket/node-agents' } as AgentConfig,
    getState: () => state,
    saveState: async (next) => {
      state = next;
    },
    runner: new ActionRunner('/tmp', executor),
    metrics: { sample: async (now?: number) => ({ at: now ?? 0, cpuPercent: 5 }) },
    agentVersion: '6.2.0',
    renewListener: async () => ({
      port: 17443,
      certificateFingerprint: TEST_CERTIFICATE_FINGERPRINT,
      certificatePem: TEST_CERTIFICATE,
    }),
    installUpdate: jest.fn(async () => undefined),
    exit,
    ioFactory: (_url, options) => {
      capturedAuthFn = options.auth as typeof capturedAuthFn;

      return socket as never;
    },
  });

  connection.start();

  let serverCipher: FrameCipher;

  /** Server side of the handshake with the real protocol functions. */
  async function handshake(serverKey = server) {
    let auth: AgentConnectAuth | undefined;

    capturedAuthFn?.((a) => (auth = a));
    const parsed = parseConnectAuth(JSON.parse(JSON.stringify(auth)));

    expect(parsed).not.toBeNull();
    const accepted = acceptSession({
      auth: parsed!,
      serverPrivateKeyPem: serverKey.privateKeyPem,
      serverEphemeral: generateEphemeralKeyPair(),
      sessionId: randomToken(16),
    });

    serverCipher = new FrameCipher(accepted.accept.sessionId, accepted.keys, 'server');
    socket.emitted = [];
    await connection.onSession(accepted.accept);

    return parsed!;
  }

  function received(): AgentMessage[] {
    const messages: AgentMessage[] = [];

    for (const frame of socket.emitted.splice(0)) {
      const value = serverCipher.decryptFrame(frame);

      if (value !== undefined) messages.push(parseAgentMessage(value) as AgentMessage);
    }

    return messages;
  }

  function sendToAgent(message: unknown) {
    for (const frame of serverCipher.encryptMessage(message)) connection.onFrame(frame);
  }

  return {
    connection,
    socket,
    server,
    identity,
    exit,
    executor,
    handshake,
    received,
    sendToAgent,
    getState: () => state,
  };
}

const flush = () => new Promise((r) => setImmediate(r));

describe('AgentConnection', () => {
  it('signs the connect with the identity key and sends an encrypted hello', async () => {
    const t = setup();
    const auth = await t.handshake();

    expect(verifyConnectAuth(auth, [t.identity.publicKey])).toBe(t.identity.publicKey);
    expect(t.connection.connected).toBe(true);

    const [hello] = t.received();

    expect(hello).toMatchObject({ t: 'hello', agentVersion: '6.2.0', protocolVersion: 1 });
    expect(hello).toHaveProperty('listener.port', 17443);
  });

  it('refuses a session accept signed by another key (no session, reconnect)', async () => {
    const t = setup();

    await t.handshake(generateSigningKeyPair());
    expect(t.connection.connected).toBe(false);
    expect(t.socket.disconnects).toBe(1);
  });

  it('runs exec actions and reports started + result', async () => {
    const t = setup();

    await t.handshake();
    t.received();
    t.sendToAgent({
      t: 'action',
      id: ACTION_ID,
      kind: 'exec',
      timeoutMs: 5000,
      payload: { mode: 'command', script: 'true' },
    });
    await flush();
    await flush();

    expect(t.received()).toEqual([
      { t: 'action.started', id: ACTION_ID },
      expect.objectContaining({ t: 'action.result', id: ACTION_ID, exitCode: 0, stdout: 'done' }),
    ]);
  });

  it('drops the session on tampered frames and ignores unknown messages', async () => {
    const t = setup();

    await t.handshake();
    t.sendToAgent({ t: 'shell', cmd: 'id' });
    await flush();
    expect(t.executor).not.toHaveBeenCalled();
    expect(t.connection.connected).toBe(true);

    t.connection.onFrame({ s: 99, f: 1, d: 'AAAA' });
    expect(t.connection.connected).toBe(false);
  });

  it('sends heartbeats with metrics and rotates the identity key when due', async () => {
    const t = setup({ identityCreatedAt: Date.now() - 10 * 86_400_000 });

    await t.handshake();
    t.received();
    t.sendToAgent({
      t: 'welcome',
      nodeId: NODE_ID,
      serverTime: Date.now(),
      heartbeatSeconds: 3600,
      metricsSeconds: 60,
      rotateAfterSeconds: 7 * 86_400,
    });
    await flush();
    await flush();

    const messages = t.received();
    const heartbeat = messages.find((m) => m.t === 'heartbeat');
    const rotate = messages.find((m) => m.t === 'rotate.request');

    expect(heartbeat).toMatchObject({ metrics: { cpuPercent: 5 } });
    expect(rotate).toBeDefined();

    if (rotate?.t !== 'rotate.request') throw new Error('no rotation');

    expect(
      verifyTranscript(rotate.publicKey, rotationTranscript('default', NODE_ID, rotate.publicKey), rotate.signature),
    ).toBe(true);
    expect(t.getState().pendingIdentityPrivateKeyPem).toBeDefined();

    t.sendToAgent({ t: 'rotate.accepted', publicKey: rotate.publicKey });
    await flush();
    await flush();

    expect(publicKeyFromPrivatePem(t.getState().identityPrivateKeyPem)).toBe(rotate.publicKey);
    expect(t.getState().pendingIdentityPrivateKeyPem).toBeUndefined();
    // Reconnects to authenticate with the new key.
    expect(t.socket.connects).toBeGreaterThan(0);
  });

  it('ignores a rotation confirmation for a key it did not request', async () => {
    const t = setup();

    await t.handshake();
    const before = t.getState().identityPrivateKeyPem;

    t.sendToAgent({ t: 'rotate.accepted', publicKey: generateSigningKeyPair().publicKey });
    await flush();
    expect(t.getState().identityPrivateKeyPem).toBe(before);
  });

  it('stops for good when revoked', async () => {
    const t = setup();

    await t.handshake();
    t.sendToAgent({ t: 'revoked' });
    await flush();
    expect(t.exit).toHaveBeenCalledWith(AGENT_EXIT_NO_RESTART);
  });
});

describe('fitResultMessage', () => {
  it('trims escape-heavy output until the serialized result fits', async () => {
    const { fitResultMessage, MAX_RESULT_MESSAGE_BYTES } = await import('./agent-connection');
    // Each control character serializes to 6 bytes (\u0001): 4 MiB raw becomes 24 MiB of JSON.
    const noisy = '\u0001'.repeat(4 * 1024 * 1024);
    const fitted = fitResultMessage({ t: 'action.result', id: 'x', stdout: noisy, stderr: noisy, truncated: false });

    expect(Buffer.byteLength(JSON.stringify(fitted))).toBeLessThanOrEqual(MAX_RESULT_MESSAGE_BYTES);
    expect(fitted.truncated).toBe(true);
    expect(fitResultMessage({ t: 'action.result', id: 'x', stdout: 'a', stderr: '', truncated: false }).truncated).toBe(
      false,
    );
  });
});

describe('AgentConnection rotation recovery', () => {
  it('tries a pending rotated key first and drops it when the server refused it', async () => {
    const pending = generateSigningKeyPair();
    const t = setup({ pendingIdentityPrivateKeyPem: pending.privateKeyPem });

    // First attempt signs with the pending key.
    const first = t.connection.prepareHandshake();

    expect(verifyConnectAuth(first, [pending.publicKey])).toBe(pending.publicKey);

    // Unauthorized: the next attempt uses the old key; the established session then drops the unconfirmed key.
    (t.connection as unknown as { onConnectError(e: Error): void }).onConnectError(new Error('Unauthorized'));
    await t.handshake();
    expect(t.getState().pendingIdentityPrivateKeyPem).toBeUndefined();
    expect(t.getState().identityPrivateKeyPem).not.toBe(pending.privateKeyPem);
  });
});
