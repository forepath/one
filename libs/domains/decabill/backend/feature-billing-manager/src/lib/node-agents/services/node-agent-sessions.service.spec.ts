import {
  buildConnectAuth,
  completeSession,
  FrameCipher,
  generateEphemeralKeyPair,
  generateSigningKeyPair,
  parseServerMessage,
  publicKeyFingerprint,
  randomToken,
  rotationTranscript,
  signTranscript,
  type AgentConnectAuth,
  type EncryptedFrame,
  type ServerMessage,
  type ServerSessionAccept,
} from '@forepath/decabill/shared/util-node-agent-protocol';

import type { NodeActionEntity } from '../entities/node-action.entity';
import type { NodeAgentEntity } from '../entities/node-agent.entity';

import { NodeAgentBusService } from './node-agent-bus.service';
import { NodeAgentSessionsService, type NodeAgentTransportSocket } from './node-agent-sessions.service';

const NODE_ID = '11111111-2222-4333-8444-555555555555';
const ITEM_ID = '22222222-2222-4333-8444-555555555555';
const ACTION_ID = '33333333-2222-4333-8444-555555555555';

function setup(agentOverrides: Partial<NodeAgentEntity> = {}) {
  const serverKey = generateSigningKeyPair();
  const identity = generateSigningKeyPair();
  const agent = {
    id: NODE_ID,
    tenantId: 'default',
    subscriptionItemId: ITEM_ID,
    status: 'enrolled',
    identityPublicKey: identity.publicKey,
    previousIdentityPublicKey: null,
    identityRotatedAt: new Date(Date.now() - 10 * 86_400_000),
    offlineSince: null,
    ...agentOverrides,
  } as NodeAgentEntity;
  const queued: NodeActionEntity = {
    id: ACTION_ID,
    nodeAgentId: NODE_ID,
    subscriptionItemId: ITEM_ID,
    kind: 'exec',
    mode: 'durable',
    purpose: 'provisioning-script',
    payload: JSON.stringify({ mode: 'file', script: '#!/bin/bash\necho hi' }),
    status: 'queued',
    timeoutMs: 60_000,
    expiresAt: new Date(Date.now() + 60_000),
  } as NodeActionEntity;
  const agents = {
    findById: jest.fn(async () => agent),
    update: jest.fn(async () => undefined),
    clearPreviousIdentity: jest.fn(async () => undefined),
    rotateIdentity: jest.fn(async () => true),
    markDisconnected: jest.fn(async () => undefined),
  };
  const actions = {
    findOpenForAgent: jest.fn(async () => [queued]),
    findById: jest.fn(async () => queued),
    transitionForAgent: jest.fn(async () => true),
  };
  const samples = { add: jest.fn(async () => undefined) };
  const serverKeys = {
    getActive: jest.fn(async () => ({ ...serverKey, fingerprint: publicKeyFingerprint(serverKey.publicKey) })),
  };
  const bus = new NodeAgentBusService();
  const enrollment = { notify: jest.fn(async () => undefined) };

  process.env['VALKEY_CACHE_ENABLED'] = 'false';
  process.env['REDIS_CACHE_ENABLED'] = 'false';
  const service = new NodeAgentSessionsService(
    agents as never,
    actions as never,
    samples as never,
    serverKeys as never,
    bus,
    enrollment as never,
  );
  const socket = {
    id: 'socket-1',
    sent: [] as EncryptedFrame[],
    accept: undefined as ServerSessionAccept | undefined,
    disconnected: false,
    emit(event: string, value: unknown) {
      if (event === 'session') this.accept = value as ServerSessionAccept;
      else this.sent.push(value as EncryptedFrame);
    },
    disconnect() {
      this.disconnected = true;
    },
  };
  let agentCipher: FrameCipher;

  function connectAuth(key = identity.privateKeyPem, overrides: Partial<AgentConnectAuth> = {}) {
    const ephemeral = generateEphemeralKeyPair();
    const auth = buildConnectAuth({
      tenantId: 'default',
      nodeId: NODE_ID,
      identityPrivateKeyPem: key,
      ephemeral,
      nonce: randomToken(16),
    });

    return { auth: { ...auth, ...overrides }, ephemeral };
  }

  async function connect(key = identity.privateKeyPem) {
    const { auth, ephemeral } = connectAuth(key);
    const authenticated = await service.authenticate(auth, 'default');

    expect(authenticated).not.toBeNull();
    await service.open(socket as unknown as NodeAgentTransportSocket, authenticated!, auth);
    const session = completeSession({
      auth,
      accept: socket.accept,
      agentEphemeral: ephemeral,
      pinnedServerPublicKey: serverKey.publicKey,
    });

    agentCipher = new FrameCipher(session.sessionId, session.keys, 'agent');
  }

  async function send(message: unknown) {
    for (const frame of agentCipher.encryptMessage(message)) {
      await service.handleFrame(socket.id, NODE_ID, JSON.parse(JSON.stringify(frame)));
    }
  }

  function received(): ServerMessage[] {
    return socket.sent.splice(0).map((frame) => parseServerMessage(agentCipher.decryptFrame(frame)) as ServerMessage);
  }

  return {
    service,
    agents,
    actions,
    samples,
    enrollment,
    bus,
    socket,
    identity,
    agent,
    connect,
    connectAuth,
    send,
    received,
  };
}

const hello = { t: 'hello', agentVersion: '6.2.0', protocolVersion: 1, facts: { hostname: 'node-1' } };

describe('NodeAgentSessionsService', () => {
  afterEach(() => {
    delete process.env['VALKEY_CACHE_ENABLED'];
    delete process.env['REDIS_CACHE_ENABLED'];
  });

  describe('authenticate', () => {
    it('accepts a fresh connect signed with the current or the previous identity key', async () => {
      const previous = generateSigningKeyPair();
      const t = setup({ previousIdentityPublicKey: previous.publicKey });

      expect(await t.service.authenticate(t.connectAuth().auth, 'default')).toMatchObject({
        identityKey: t.identity.publicKey,
      });
      expect(await t.service.authenticate(t.connectAuth(previous.privateKeyPem).auth, 'default')).toMatchObject({
        identityKey: previous.publicKey,
      });
    });

    it('refuses unknown keys, other tenants, stale timestamps, revoked agents and replays', async () => {
      const t = setup();
      const { auth } = t.connectAuth();

      expect(
        await t.service.authenticate(t.connectAuth(generateSigningKeyPair().privateKeyPem).auth, 'default'),
      ).toBeNull();
      expect(await t.service.authenticate(auth, 'other-tenant')).toBeNull();
      expect(
        await t.service.authenticate(t.connectAuth(undefined, { ts: Date.now() - 300_000 }).auth, 'default'),
      ).toBeNull();
      expect(await t.service.authenticate({ garbage: true }, 'default')).toBeNull();

      expect(await t.service.authenticate(auth, 'default')).not.toBeNull();
      // The same signed connect a second time (captured and replayed).
      expect(await t.service.authenticate(auth, 'default')).toBeNull();

      const revoked = setup({ status: 'revoked' });

      expect(await revoked.service.authenticate(revoked.connectAuth().auth, 'default')).toBeNull();
    });
  });

  it('answers hello with welcome and dispatches the open actions', async () => {
    const t = setup();

    await t.connect();
    await t.send(hello);

    const [welcome, action] = t.received();

    expect(welcome).toMatchObject({ t: 'welcome', nodeId: NODE_ID });
    expect(action).toMatchObject({ t: 'action', id: ACTION_ID, kind: 'exec', payload: { mode: 'file' } });
    expect(t.agents.update).toHaveBeenCalledWith(
      NODE_ID,
      expect.objectContaining({ connected: true, agentVersion: '6.2.0' }),
    );
    expect(t.actions.transitionForAgent).toHaveBeenCalledWith(
      ACTION_ID,
      NODE_ID,
      ['queued'],
      expect.objectContaining({ status: 'dispatched' }),
    );
    expect(t.service.isLive(NODE_ID)).toBe(true);
  });

  it('retires the previous key once the agent used the new one and reports a return from offline', async () => {
    const t = setup({ previousIdentityPublicKey: generateSigningKeyPair().publicKey, offlineSince: new Date() });

    await t.connect();
    await t.send(hello);
    expect(t.agents.clearPreviousIdentity).toHaveBeenCalledWith(NODE_ID);
    expect(t.enrollment.notify).toHaveBeenCalledWith('node_agent.online', NODE_ID, ITEM_ID);
  });

  it('stores results scoped to the session agent and reports failed durable actions', async () => {
    const t = setup();

    await t.connect();
    await t.send(hello);
    await t.send({
      t: 'action.result',
      id: ACTION_ID,
      exitCode: 2,
      stdout: 'o',
      stderr: 'e',
      truncated: false,
      durationMs: 5,
    });

    expect(t.actions.transitionForAgent).toHaveBeenLastCalledWith(
      ACTION_ID,
      NODE_ID,
      ['dispatched', 'running', 'queued'],
      expect.objectContaining({ status: 'failed', exitCode: 2, payload: null }),
    );
    expect(t.enrollment.notify).toHaveBeenCalledWith(
      'node_action.failed',
      NODE_ID,
      ITEM_ID,
      expect.objectContaining({ actionId: ACTION_ID }),
    );
  });

  it('stores heartbeat metrics', async () => {
    const t = setup();

    await t.connect();
    await t.send(hello);
    await t.send({ t: 'heartbeat', metrics: { at: Date.now(), cpuPercent: 12 } });
    expect(t.samples.add).toHaveBeenCalledWith(
      expect.objectContaining({ subscriptionItemId: ITEM_ID, metrics: expect.objectContaining({ cpuPercent: 12 }) }),
    );
  });

  it('rotates the identity key only with a valid self-signature', async () => {
    const t = setup();
    const next = generateSigningKeyPair();

    await t.connect();
    await t.send(hello);
    t.received();
    await t.send({
      t: 'rotate.request',
      publicKey: next.publicKey,
      signature: signTranscript(
        next.privateKeyPem,
        rotationTranscript('default', NODE_ID, generateSigningKeyPair().publicKey),
      ),
    });
    expect(t.agents.rotateIdentity).not.toHaveBeenCalled();

    await t.send({
      t: 'rotate.request',
      publicKey: next.publicKey,
      signature: signTranscript(next.privateKeyPem, rotationTranscript('default', NODE_ID, next.publicKey)),
    });
    expect(t.agents.rotateIdentity).toHaveBeenCalledWith(
      NODE_ID,
      t.identity.publicKey,
      next.publicKey,
      expect.any(Date),
    );
    expect(t.received()).toEqual([{ t: 'rotate.accepted', publicKey: next.publicKey }]);
  });

  it('refuses rotations sooner than the minimum interval', async () => {
    const t = setup({ identityRotatedAt: new Date() });
    const next = generateSigningKeyPair();

    await t.connect();
    await t.send(hello);
    await t.send({
      t: 'rotate.request',
      publicKey: next.publicKey,
      signature: signTranscript(next.privateKeyPem, rotationTranscript('default', NODE_ID, next.publicKey)),
    });
    expect(t.agents.rotateIdentity).not.toHaveBeenCalled();
  });

  it('disconnects on invalid frames and when the frame budget is exceeded', async () => {
    const t = setup();

    await t.connect();
    await t.service.handleFrame(t.socket.id, NODE_ID, { s: 5, f: 1, d: 'AAAA' });
    expect(t.socket.disconnected).toBe(true);

    const flood = setup();

    await flood.connect();

    for (let i = 0; i < 401; i++) await flood.send({ t: 'heartbeat' });

    expect(flood.socket.disconnected).toBe(true);
  });

  it('ignores frames of sockets that are not the current session of the node', async () => {
    const t = setup();

    await t.connect();
    await t.service.handleFrame('other-socket', NODE_ID, { s: 0, f: 1, d: 'AAAA' });
    expect(t.socket.disconnected).toBe(false);
  });

  it('tells a revoked agent and disconnects it on the control channel', async () => {
    const t = setup();

    t.service.onModuleInit();
    await t.connect();
    await t.send(hello);
    t.received();
    t.bus.publishControl({ tenantId: 'default', nodeAgentId: NODE_ID, command: 'revoke' });
    await new Promise((resolve) => setImmediate(resolve));
    expect(t.received()).toEqual([{ t: 'revoked' }]);
    expect(t.socket.disconnected).toBe(true);
    t.service.onModuleDestroy();
  });

  it('marks the agent disconnected when its current socket closes', async () => {
    const t = setup();

    await t.connect();
    await t.service.close('stale-socket', NODE_ID);
    expect(t.agents.markDisconnected).not.toHaveBeenCalled();
    await t.service.close(t.socket.id, NODE_ID);
    expect(t.agents.markDisconnected).toHaveBeenCalledWith(NODE_ID, expect.any(Date), null);
  });

  it('accepts one hello per session and ignores messages before it', async () => {
    const t = setup();

    await t.connect();
    await t.send({ t: 'heartbeat', metrics: { at: Date.now(), cpuPercent: 1 } });
    expect(t.samples.add).not.toHaveBeenCalled();
    await t.send(hello);
    await t.send(hello);
    expect(t.actions.findOpenForAgent).toHaveBeenCalledTimes(1);
  });

  it('ends a live session once the agent was revoked (even without the control channel)', async () => {
    const t = setup();

    await t.connect();
    await t.send(hello);
    t.received();
    (t.agent as { status: string }).status = 'revoked';
    // The periodic re-check is due.
    (t.service as unknown as { sessions: Map<string, { lastRecheckAt: number }> }).sessions.get(
      NODE_ID,
    )!.lastRecheckAt = 0;
    await t.send({ t: 'heartbeat' });

    expect(t.received()).toEqual([{ t: 'revoked' }]);
    expect(t.socket.disconnected).toBe(true);
    expect(t.service.isLive(NODE_ID)).toBe(false);
  });

  it('limits connect attempts per node before touching the database', async () => {
    const t = setup();

    for (let i = 0; i < 12; i++) await t.service.authenticate(t.connectAuth().auth, 'default');

    t.agents.findById.mockClear();
    expect(await t.service.authenticate(t.connectAuth().auth, 'default')).toBeNull();
    expect(t.agents.findById).not.toHaveBeenCalled();
  });
});
