import {
  acceptSession,
  FrameCipher,
  generateEphemeralKeyPair,
  isFreshTimestamp,
  NODE_AGENT_DEFAULT_MAX_OUTPUT_BYTES,
  NODE_AGENT_MAX_CLOCK_SKEW_MS,
  NODE_AGENT_MIN_PROTOCOL_VERSION,
  NODE_AGENT_PROTOCOL_VERSION,
  parseAgentMessage,
  parseConnectAuth,
  randomToken,
  rotationTranscript,
  verifyConnectAuth,
  verifyTranscript,
  type AgentMessage,
  type EncryptedFrame,
  type ServerMessage,
  type ServerSessionAccept,
} from '@forepath/decabill/shared/util-node-agent-protocol';
import { runWithTenantId } from '@forepath/shared/backend';
import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';

import type { NodeActionEntity } from '../entities/node-action.entity';
import type { NodeAgentEntity } from '../entities/node-agent.entity';
import { nodeAgentHeartbeatSeconds, nodeAgentKeyRotationDays, nodeAgentMetricsSeconds } from '../node-agent.settings';
import { NodeActionsRepository } from '../repositories/node-actions.repository';
import { NodeAgentMetricSamplesRepository } from '../repositories/node-agent-misc.repositories';
import { NodeAgentsRepository } from '../repositories/node-agents.repository';

import { NodeAgentBusService } from './node-agent-bus.service';
import { NodeAgentEnrollmentService } from './node-agent-enrollment.service';
import { NodeAgentServerKeyService } from './node-agent-server-key.service';

/** Transport of one live connection (implemented by the gateway around a Socket.IO socket). */
export interface NodeAgentTransportSocket {
  id: string;
  emit(event: 'session', accept: ServerSessionAccept): void;
  emit(event: 'frame', frame: EncryptedFrame): void;
  disconnect(): void;
}

export interface AuthenticatedAgent {
  agent: NodeAgentEntity;
  tenantId: string;
  /** Identity key the connect was signed with. */
  identityKey: string;
  nonce: string;
}

interface LiveSession {
  socket: NodeAgentTransportSocket;
  tenantId: string;
  nodeAgentId: string;
  subscriptionItemId: string;
  identityKey: string;
  cipher: FrameCipher;
  helloReceived: boolean;
  /** Set by the hello (equals the agent's `last_connected_at`); guards the disconnect update across processes. */
  connectedAt: Date | null;
  lastHeartbeatWriteAt: number;
  lastRecheckAt: number;
  windowStart: number;
  windowFrames: number;
}

/** Frames an agent may send per 10 s window before it is disconnected (log floods, misbehaving agents). */
const FRAME_BUDGET_PER_WINDOW = 400;
/** The agent row is re-checked (revoked, re-enrolled, key retired) at most this often per live session. */
const RECHECK_INTERVAL_MS = 30_000;
const MAX_TRACKED_SAMPLE_AGENTS = 100_000;
const BUDGET_WINDOW_MS = 10_000;
/** Key rotations are refused more often than this (no churn by a compromised or buggy agent). */
const MIN_ROTATION_INTERVAL_MS = 60 * 60_000;
const MAX_OUTPUT_STORED_CHARS = NODE_AGENT_DEFAULT_MAX_OUTPUT_BYTES;

/**
 * Server side of the node agent protocol in the API process: authenticates connects (signature, freshness, nonce,
 * enrolled and not revoked), runs the session handshake, decrypts frames and applies agent messages. Every database
 * write is scoped to the agent of the session; an agent can never touch another node's actions.
 */
@Injectable()
export class NodeAgentSessionsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(NodeAgentSessionsService.name);
  private readonly sessions = new Map<string, LiveSession>();
  /** Last stored host metric sample per agent (not per session: reconnects must not add samples). */
  private readonly lastSampleAt = new Map<string, number>();
  private readonly unsubscribers: Array<() => void> = [];
  private readonly connectLimiter = new ConnectRateLimiter();

  constructor(
    private readonly agents: NodeAgentsRepository,
    private readonly actions: NodeActionsRepository,
    private readonly samples: NodeAgentMetricSamplesRepository,
    private readonly serverKeys: NodeAgentServerKeyService,
    private readonly bus: NodeAgentBusService,
    private readonly enrollment: NodeAgentEnrollmentService,
  ) {}

  onModuleInit(): void {
    this.unsubscribers.push(
      this.bus.onDispatch((event) => {
        const session = this.sessions.get(event.nodeAgentId);

        if (session?.helloReceived && session.tenantId === event.tenantId) {
          runWithTenantId(event.tenantId, () => this.dispatchById(session, event.actionId)).catch((error: unknown) =>
            this.logger.warn(`Dispatch of node action ${event.actionId} failed: ${(error as Error).message}`),
          );
        }
      }),
      this.bus.onControl((event) => {
        const session = this.sessions.get(event.nodeAgentId);

        if (!session || session.tenantId !== event.tenantId) return;

        if (event.command === 'revoke') this.send(session, { t: 'revoked' });

        session.socket.disconnect();
      }),
    );
  }

  onModuleDestroy(): void {
    this.unsubscribers.splice(0).forEach((unsubscribe) => unsubscribe());
  }

  get liveCount(): number {
    return this.sessions.size;
  }

  isLive(nodeAgentId: string): boolean {
    return this.sessions.get(nodeAgentId)?.helloReceived === true;
  }

  /** Handshake middleware: null for every refusal (the caller answers "Unauthorized" without details). */
  async authenticate(
    rawAuth: unknown,
    handshakeTenantId: string,
    now = Date.now(),
  ): Promise<AuthenticatedAgent | null> {
    const auth = parseConnectAuth(rawAuth);

    if (
      !auth ||
      auth.tenantId !== handshakeTenantId ||
      auth.v < NODE_AGENT_MIN_PROTOCOL_VERSION ||
      auth.v > NODE_AGENT_PROTOCOL_VERSION ||
      !isFreshTimestamp(auth.ts, now)
    ) {
      return null;
    }

    // Before any database work: a handful of connects per node and minute, and a process-wide ceiling.
    if (!this.connectLimiter.allow(auth.nodeId, now)) return null;

    return await runWithTenantId(auth.tenantId, async () => {
      const agent = await this.agents.findById(auth.nodeId);

      if (!agent || agent.status !== 'enrolled') return null;

      const identityKey = verifyConnectAuth(auth, [agent.identityPublicKey, agent.previousIdentityPublicKey]);

      if (!identityKey) return null;

      // Replay protection: a signed connect is accepted once (the window covers the allowed clock skew both ways).
      if (
        !(await this.bus.claimNonce(
          `connect:${agent.id}`,
          auth.nonce,
          Math.ceil((NODE_AGENT_MAX_CLOCK_SKEW_MS * 2) / 1000),
        ))
      ) {
        return null;
      }

      return { agent, tenantId: auth.tenantId, identityKey, nonce: auth.nonce };
    });
  }

  /** After authentication: sends the signed session accept and registers the session (replacing an older one). */
  async open(socket: NodeAgentTransportSocket, authenticated: AuthenticatedAgent, rawAuth: unknown): Promise<void> {
    const auth = parseConnectAuth(rawAuth);

    if (!auth) {
      socket.disconnect();

      return;
    }

    const serverKey = await this.serverKeys.getActive(authenticated.tenantId);
    const sessionId = randomToken(16);
    const { accept, keys } = acceptSession({
      auth,
      serverPrivateKeyPem: serverKey.privateKeyPem,
      serverEphemeral: generateEphemeralKeyPair(),
      sessionId,
    });
    const previous = this.sessions.get(authenticated.agent.id);

    if (previous && previous.socket.id !== socket.id) {
      this.logger.log(`Node agent ${authenticated.agent.id} reconnected; closing the previous connection`);
      this.sessions.delete(authenticated.agent.id);
      previous.socket.disconnect();
    }

    this.sessions.set(authenticated.agent.id, {
      socket,
      tenantId: authenticated.tenantId,
      nodeAgentId: authenticated.agent.id,
      subscriptionItemId: authenticated.agent.subscriptionItemId,
      identityKey: authenticated.identityKey,
      cipher: new FrameCipher(sessionId, keys, 'server'),
      helloReceived: false,
      connectedAt: null,
      lastHeartbeatWriteAt: 0,
      lastRecheckAt: Date.now(),
      windowStart: Date.now(),
      windowFrames: 0,
    });
    socket.emit('session', accept);
  }

  async close(socketId: string, nodeAgentId: string | undefined): Promise<void> {
    if (!nodeAgentId) return;

    const session = this.sessions.get(nodeAgentId);

    if (!session || session.socket.id !== socketId) return;

    this.sessions.delete(nodeAgentId);
    await runWithTenantId(session.tenantId, () =>
      this.agents.markDisconnected(nodeAgentId, new Date(), session.connectedAt),
    ).catch((error: unknown) =>
      this.logger.warn(`Failed to mark agent ${nodeAgentId} disconnected: ${(error as Error).message}`),
    );
  }

  /** One `frame` event. Integrity failures and budget overruns end the connection. */
  async handleFrame(socketId: string, nodeAgentId: string | undefined, frame: unknown): Promise<void> {
    const session = nodeAgentId ? this.sessions.get(nodeAgentId) : undefined;

    if (!session || session.socket.id !== socketId) return;

    const now = Date.now();

    if (now - session.windowStart >= BUDGET_WINDOW_MS) {
      session.windowStart = now;
      session.windowFrames = 0;
    }

    session.windowFrames += 1;

    if (session.windowFrames > FRAME_BUDGET_PER_WINDOW) {
      this.logger.warn(`Node agent ${session.nodeAgentId} exceeded its frame budget; disconnecting`);
      session.socket.disconnect();

      return;
    }

    let decrypted: unknown;

    try {
      decrypted = session.cipher.decryptFrame(frame);
    } catch (error) {
      this.logger.warn(
        `Node agent ${session.nodeAgentId} sent an invalid frame (${(error as Error).message}); disconnecting`,
      );
      session.socket.disconnect();

      return;
    }

    if (decrypted === undefined) return;

    const message = parseAgentMessage(decrypted);

    if (!message) {
      this.logger.warn(`Node agent ${session.nodeAgentId} sent an unknown message`);

      return;
    }

    await runWithTenantId(session.tenantId, () => this.apply(session, message)).catch((error: unknown) =>
      this.logger.warn(`Node agent ${session.nodeAgentId} message ${message.t} failed: ${(error as Error).message}`),
    );
  }

  private async apply(session: LiveSession, message: AgentMessage): Promise<void> {
    const now = new Date();

    // One hello per session, and nothing else before it.
    if (message.t === 'hello') {
      if (session.helloReceived) return;

      return await this.onHello(session, message, now);
    }

    if (!session.helloReceived) return;

    if (now.getTime() - session.lastRecheckAt >= RECHECK_INTERVAL_MS && !(await this.recheck(session, now))) return;

    switch (message.t) {
      case 'heartbeat': {
        // At most one write per half heartbeat interval, however often the agent sends.
        if (now.getTime() - session.lastHeartbeatWriteAt >= (nodeAgentHeartbeatSeconds() * 1000) / 2) {
          session.lastHeartbeatWriteAt = now.getTime();
          await this.agents.update(session.nodeAgentId, { lastSeenAt: now, connected: true });
        }

        const lastSample = this.lastSampleAt.get(session.nodeAgentId) ?? 0;

        if (message.metrics && now.getTime() - lastSample >= (nodeAgentMetricsSeconds() * 1000) / 2) {
          if (this.lastSampleAt.size > MAX_TRACKED_SAMPLE_AGENTS) this.lastSampleAt.clear();

          this.lastSampleAt.set(session.nodeAgentId, now.getTime());
          await this.samples.add({
            subscriptionItemId: session.subscriptionItemId,
            nodeAgentId: session.nodeAgentId,
            collectedAt: now,
            metrics: message.metrics,
          });
        }

        return;
      }

      case 'action.started':
        await this.actions.transitionForAgent(message.id, session.nodeAgentId, ['dispatched', 'queued'], {
          status: 'running',
          startedAt: now,
        });

        return;
      case 'action.result':
        return await this.onResult(session, message, now);
      case 'rotate.request':
        return await this.onRotate(session, message.publicKey, message.signature, now);
      case 'listener.update':
        await this.agents.update(session.nodeAgentId, {
          listenerPort: message.listener.port,
          listenerFingerprint: message.listener.certificateFingerprint,
          listenerCertificate: message.listener.certificatePem,
        });

        return;
    }
  }

  private async onHello(
    session: LiveSession,
    message: Extract<AgentMessage, { t: 'hello' }>,
    now: Date,
  ): Promise<void> {
    const agent = await this.agents.findById(session.nodeAgentId);

    if (!agent || agent.status !== 'enrolled') {
      session.socket.disconnect();

      return;
    }

    session.connectedAt = now;
    session.lastHeartbeatWriteAt = now.getTime();
    await this.agents.update(session.nodeAgentId, {
      connected: true,
      lastSeenAt: now,
      lastConnectedAt: now,
      offlineSince: null,
      agentVersion: message.agentVersion,
      protocolVersion: message.protocolVersion,
      hostFacts: { ...message.facts },
      ...(message.listener
        ? {
            listenerPort: message.listener.port,
            listenerFingerprint: message.listener.certificateFingerprint,
            listenerCertificate: message.listener.certificatePem,
          }
        : {}),
    });

    // The agent authenticated with its current key: the key before the last rotation is no longer needed.
    if (agent.previousIdentityPublicKey && session.identityKey === agent.identityPublicKey) {
      await this.agents.clearPreviousIdentity(session.nodeAgentId);
    }

    if (agent.offlineSince) {
      await this.enrollment.notify('node_agent.online', session.nodeAgentId, session.subscriptionItemId);
    }

    session.helloReceived = true;
    this.send(session, {
      t: 'welcome',
      nodeId: session.nodeAgentId,
      serverTime: now.getTime(),
      heartbeatSeconds: nodeAgentHeartbeatSeconds(),
      metricsSeconds: nodeAgentMetricsSeconds(),
      rotateAfterSeconds: nodeAgentKeyRotationDays() * 86_400,
    });

    for (const action of await this.actions.findOpenForAgent(session.nodeAgentId)) {
      this.dispatch(session, action);
    }
  }

  private async onResult(
    session: LiveSession,
    message: Extract<AgentMessage, { t: 'action.result' }>,
    now: Date,
  ): Promise<void> {
    const succeeded = message.exitCode === 0 && !message.error;
    // Same rule as the agent: the beginning of each stream is kept (parsable JSON output stays parsable).
    const output = JSON.stringify({
      stdout: message.stdout.slice(0, MAX_OUTPUT_STORED_CHARS),
      stderr: message.stderr.slice(0, MAX_OUTPUT_STORED_CHARS),
      truncated:
        message.truncated ||
        message.stdout.length > MAX_OUTPUT_STORED_CHARS ||
        message.stderr.length > MAX_OUTPUT_STORED_CHARS,
    });
    const updated = await this.actions.transitionForAgent(
      message.id,
      session.nodeAgentId,
      ['dispatched', 'running', 'queued'],
      {
        status: succeeded ? 'succeeded' : 'failed',
        finishedAt: now,
        exitCode: message.exitCode,
        output,
        error: message.error?.slice(0, 500) ?? null,
        payload: null,
      },
    );

    if (!updated) return;

    this.bus.publishResult({ tenantId: session.tenantId, actionId: message.id });

    if (!succeeded) {
      const action = await this.actions.findById(message.id);

      if (action?.mode === 'durable') {
        this.publishActionFailed(session, action, message.exitCode, message.error);
      }
    }
  }

  private async onRotate(session: LiveSession, publicKey: string, signature: string, now: Date): Promise<void> {
    const agent = await this.agents.findById(session.nodeAgentId);

    if (
      !agent ||
      agent.status !== 'enrolled' ||
      session.identityKey !== agent.identityPublicKey ||
      publicKey === agent.identityPublicKey ||
      !verifyTranscript(publicKey, rotationTranscript(session.tenantId, session.nodeAgentId, publicKey), signature) ||
      (agent.identityRotatedAt && now.getTime() - agent.identityRotatedAt.getTime() < MIN_ROTATION_INTERVAL_MS)
    ) {
      this.logger.warn(`Refused identity key rotation of node agent ${session.nodeAgentId}`);

      return;
    }

    if (!(await this.agents.rotateIdentity(session.nodeAgentId, session.identityKey, publicKey, now))) return;

    this.send(session, { t: 'rotate.accepted', publicKey });
    await this.enrollment.notify('node_agent.key_rotated', session.nodeAgentId, session.subscriptionItemId);
  }

  /**
   * Revocation, re-enrollment and key retirement apply to live sessions too (even without the control channel): the
   * session ends unless the agent is still enrolled and the session key is still accepted.
   */
  private async recheck(session: LiveSession, now: Date): Promise<boolean> {
    session.lastRecheckAt = now.getTime();
    const agent = await this.agents.findById(session.nodeAgentId);
    const valid =
      !!agent &&
      agent.status === 'enrolled' &&
      (session.identityKey === agent.identityPublicKey || session.identityKey === agent.previousIdentityPublicKey);

    if (!valid) {
      this.logger.warn(`Node agent ${session.nodeAgentId} is no longer valid for this session; disconnecting`);

      if (agent?.status === 'revoked') this.send(session, { t: 'revoked' });

      this.sessions.delete(session.nodeAgentId);
      session.socket.disconnect();
    }

    return valid;
  }

  private async dispatchById(session: LiveSession, actionId: string): Promise<void> {
    if (!(await this.recheck(session, new Date()))) return;

    const action = await this.actions.findById(actionId);

    if (action && action.nodeAgentId === session.nodeAgentId) this.dispatch(session, action);
  }

  private dispatch(session: LiveSession, action: NodeActionEntity): void {
    if (!action.payload || !['queued', 'dispatched', 'running'].includes(action.status)) return;

    if (action.status === 'queued' && action.expiresAt.getTime() <= Date.now()) return;

    let payload: ServerMessage & { t: 'action' };

    try {
      payload = {
        t: 'action',
        id: action.id,
        kind: action.kind as 'exec' | 'agent.update',
        timeoutMs: action.timeoutMs,
        payload: JSON.parse(action.payload),
      };
    } catch {
      return;
    }

    this.send(session, payload);

    if (action.status === 'queued') {
      void this.actions
        .transitionForAgent(action.id, session.nodeAgentId, ['queued'], {
          status: 'dispatched',
          dispatchedAt: new Date(),
        })
        .catch(() => undefined);
    }
  }

  private send(session: LiveSession, message: ServerMessage): void {
    for (const frame of session.cipher.encryptMessage(message)) {
      session.socket.emit('frame', frame);
    }
  }

  private publishActionFailed(
    session: LiveSession,
    action: NodeActionEntity,
    exitCode: number | null,
    error?: string,
  ): void {
    void this.enrollment.notify('node_action.failed', session.nodeAgentId, session.subscriptionItemId, {
      actionId: action.id,
      purpose: action.purpose,
      exitCode,
      error: error ?? null,
    });
  }
}

/**
 * Connect attempts per node id (fixed one-minute window) plus a process-wide ceiling per second. Not per IP: behind a
 * reverse proxy every agent shares the proxy address.
 */
export class ConnectRateLimiter {
  private readonly perNode = new Map<string, { start: number; count: number }>();
  private globalStart = 0;
  private globalCount = 0;

  constructor(
    private readonly perNodePerMinute = 12,
    private readonly globalPerSecond = 200,
  ) {}

  allow(nodeId: string, now = Date.now()): boolean {
    if (now - this.globalStart >= 1_000) {
      this.globalStart = now;
      this.globalCount = 0;
    }

    if (++this.globalCount > this.globalPerSecond) return false;

    const entry = this.perNode.get(nodeId);

    if (!entry || now - entry.start >= 60_000) {
      if (this.perNode.size > 50_000) this.perNode.clear();

      this.perNode.set(nodeId, { start: now, count: 1 });

      return true;
    }

    entry.count += 1;

    return entry.count <= this.perNodePerMinute;
  }
}
