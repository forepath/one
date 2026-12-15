import { arch, cpus, hostname, release, type } from 'node:os';

import {
  buildConnectAuth,
  completeSession,
  FrameCipher,
  generateEphemeralKeyPair,
  generateSigningKeyPair,
  NODE_AGENT_MAX_SESSION_AGE_MS,
  NODE_AGENT_PROTOCOL_VERSION,
  parseServerMessage,
  publicKeyFromPrivatePem,
  randomToken,
  rotationTranscript,
  signTranscript,
  type AgentConnectAuth,
  type AgentMessage,
  type EphemeralKeyPair,
  type ListenerInfo,
  type NodeAgentExecPayload,
  type NodeAgentUpdatePayload,
  type ServerActionMessage,
  type ServerMessage,
  type ServerWelcomeMessage,
} from '@forepath/decabill/shared/util-node-agent-protocol';
import { Logger } from '@nestjs/common';
import { io, type ManagerOptions, type Socket, type SocketOptions } from 'socket.io-client';

import { INTERRUPTED_ERROR, type ActionJournal } from '../actions/action-journal';
import type { ActionRunner } from '../actions/action-runner';
import type { AgentConfig } from '../config/agent-config';
import type { AgentState } from '../config/agent-state';
import type { HostMetricsSampler } from '../metrics/host-metrics';

/** Exit code for "do not restart" (systemd `RestartPreventExitStatus=78`): revoked or not enrollable. */
export const AGENT_EXIT_NO_RESTART = 78;

export interface AgentConnectionDeps {
  config: AgentConfig;
  getState: () => AgentState;
  saveState: (state: AgentState) => Promise<void>;
  runner: ActionRunner;
  metrics: Pick<HostMetricsSampler, 'sample'>;
  agentVersion: string;
  /** Renews the listener certificate (after a key rotation) and returns its info; undefined without listener. */
  renewListener?: (force: boolean) => Promise<ListenerInfo | undefined>;
  installUpdate: (payload: NodeAgentUpdatePayload) => Promise<void>;
  /** Persistent action journal (shared with the runner); without it, at-most-once holds per process only. */
  journal?: ActionJournal;
  exit: (code: number) => void;
  ioFactory?: (url: string, options: Partial<ManagerOptions & SocketOptions>) => Socket;
  now?: () => number;
}

interface PendingHandshake {
  auth: AgentConnectAuth;
  ephemeral: EphemeralKeyPair;
  usedPendingKey: boolean;
}

/**
 * Outbound connection to Decabill. Every (re)connect runs a fresh signed handshake with new ephemeral keys; all
 * messages travel AES-GCM encrypted end to end inside Socket.IO `frame` events, so TLS terminating proxies only see
 * ciphertext. The node never accepts commands that are not part of an established session.
 */
export class AgentConnection {
  private readonly logger = new Logger(AgentConnection.name);
  private socket: Socket | null = null;
  private cipher: FrameCipher | null = null;
  private handshake: PendingHandshake | null = null;
  private sessionStartedAt = 0;
  private welcome: ServerWelcomeMessage | null = null;
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  private lastMetricsAt = 0;
  /** With a pending rotated key the agent tries it first; an Unauthorized answer switches to the old key once. */
  private preferOldKey = false;
  private stopped = false;
  /** Results finished while disconnected; sent after the next handshake. */
  private readonly unsentResults = new Map<string, AgentMessage>();

  constructor(private readonly deps: AgentConnectionDeps) {}

  private get now(): number {
    return (this.deps.now ?? Date.now)();
  }

  get connected(): boolean {
    return this.cipher !== null;
  }

  start(): void {
    const factory = this.deps.ioFactory ?? ((url, options) => io(url, options));

    this.socket = factory(this.deps.config.socketUrl, {
      transports: ['websocket'],
      reconnection: true,
      reconnectionDelay: 2_000,
      reconnectionDelayMax: 60_000,
      randomizationFactor: 0.5,
      extraHeaders: { 'x-tenant': this.deps.config.tenantId },
      auth: (cb: (auth: AgentConnectAuth) => void) => cb(this.prepareHandshake()),
    });
    this.socket.on('session', (accept: unknown) => this.onSession(accept));
    this.socket.on('frame', (frame: unknown) => this.onFrame(frame));
    this.socket.on('disconnect', (reason: string) => this.onDisconnect(reason));
    this.socket.on('connect_error', (error: Error) => this.onConnectError(error));
  }

  stop(): void {
    this.stopped = true;
    this.clearSession();
    this.socket?.removeAllListeners();
    this.socket?.disconnect();
    this.socket = null;
  }

  /** Exposed for tests: the handshake auth for the next connect attempt. */
  prepareHandshake(): AgentConnectAuth {
    const state = this.deps.getState();
    const usePending = !this.preferOldKey && !!state.pendingIdentityPrivateKeyPem;
    const ephemeral = generateEphemeralKeyPair();
    const auth = buildConnectAuth({
      tenantId: state.tenantId,
      nodeId: state.nodeId,
      identityPrivateKeyPem: (usePending ? state.pendingIdentityPrivateKeyPem : state.identityPrivateKeyPem) as string,
      ephemeral,
      nonce: randomToken(16),
      now: this.now,
    });

    this.handshake = { auth, ephemeral, usedPendingKey: usePending };

    return auth;
  }

  /** Exposed for tests. */
  async onSession(accept: unknown): Promise<void> {
    const handshake = this.handshake;

    this.handshake = null;

    if (!handshake) {
      this.dropConnection('Unexpected session accept');

      return;
    }

    try {
      const state = this.deps.getState();
      const session = completeSession({
        auth: handshake.auth,
        accept,
        agentEphemeral: handshake.ephemeral,
        pinnedServerPublicKey: state.serverPublicKey,
      });

      this.cipher = new FrameCipher(session.sessionId, session.keys, 'agent');
      this.sessionStartedAt = this.now;

      if (handshake.usedPendingKey && state.pendingIdentityPrivateKeyPem) {
        // The server already switched to the rotated key (its confirmation was lost): adopt it.
        await this.promotePendingKey();
      } else if (state.pendingIdentityPrivateKeyPem) {
        // The server refused the pending key, so it never registered the rotation: drop it and rotate again later.
        await this.deps.saveState({ ...state, pendingIdentityPrivateKeyPem: undefined });
      }

      this.preferOldKey = false;
      this.logger.log('Session established');
      const listener = await this.safeRenewListener(false);

      this.send({
        t: 'hello',
        agentVersion: this.deps.agentVersion,
        protocolVersion: NODE_AGENT_PROTOCOL_VERSION,
        facts: {
          hostname: hostname(),
          os: type(),
          kernel: release(),
          arch: arch(),
          cpus: cpus().length,
          nodeVersion: process.versions.node,
        },
        listener,
      });

      for (const result of this.unsentResults.values()) this.send(result);
      this.unsentResults.clear();
    } catch (error) {
      this.dropConnection(`Handshake failed: ${(error as Error).message}`);
    }
  }

  /** Exposed for tests. */
  onFrame(frame: unknown): void {
    if (!this.cipher) {
      this.dropConnection('Frame before session');

      return;
    }

    let decrypted: unknown;

    try {
      decrypted = this.cipher.decryptFrame(frame);
    } catch (error) {
      this.dropConnection(`Rejected frame: ${(error as Error).message}`);

      return;
    }

    if (decrypted === undefined) return;

    const message = parseServerMessage(decrypted);

    if (!message) {
      this.logger.warn('Ignored unknown server message');

      return;
    }

    this.handle(message).catch((error: unknown) =>
      this.logger.error(`Handling ${message.t} failed: ${error instanceof Error ? error.message : String(error)}`),
    );
  }

  private async handle(message: ServerMessage): Promise<void> {
    switch (message.t) {
      case 'welcome':
        this.welcome = message;
        this.startHeartbeat(message);
        break;
      case 'action':
        await this.handleAction(message);
        break;
      case 'rotate.accepted':
        await this.onRotateAccepted(message.publicKey);
        break;
      case 'revoked':
        this.logger.warn('This node was revoked in Decabill; stopping');
        this.stop();
        this.deps.exit(AGENT_EXIT_NO_RESTART);
        break;
    }
  }

  private async handleAction(action: ServerActionMessage): Promise<void> {
    if (action.kind === 'exec') {
      const exec = action as ServerActionMessage & { payload: NodeAgentExecPayload };

      if (!this.deps.runner.isKnown(action.id)) this.send({ t: 'action.started', id: action.id });

      const result = await this.deps.runner.run(exec);

      this.sendOrKeep(fitResultMessage({ t: 'action.result' as const, id: action.id, ...result }));

      return;
    }

    // agent.update: never run twice (a lost result after the restart must not trigger another update + restart).
    const journaled = await this.deps.journal?.lookup(action.id);

    if (journaled) {
      this.sendOrKeep({
        t: 'action.result',
        id: action.id,
        ...(journaled.state === 'finished'
          ? journaled.result
          : { exitCode: null, stdout: '', stderr: '', truncated: false, durationMs: 0, error: INTERRUPTED_ERROR }),
      });

      return;
    }

    this.send({ t: 'action.started', id: action.id });
    await this.deps.journal?.markStarted(action.id);

    try {
      await this.deps.installUpdate(action.payload as NodeAgentUpdatePayload);
      await this.deps.journal?.saveResult(action.id, {
        exitCode: 0,
        stdout: '',
        stderr: '',
        truncated: false,
        durationMs: 0,
      });
      this.sendOrKeep({
        t: 'action.result',
        id: action.id,
        exitCode: 0,
        stdout: '',
        stderr: '',
        truncated: false,
        durationMs: 0,
      });
      this.logger.log('Update installed; restarting');
      setTimeout(() => this.deps.exit(0), 1_000);
    } catch (error) {
      this.sendOrKeep({
        t: 'action.result',
        id: action.id,
        exitCode: null,
        stdout: '',
        stderr: '',
        truncated: false,
        durationMs: 0,
        error: (error as Error).message,
      });
    }
  }

  private startHeartbeat(welcome: ServerWelcomeMessage): void {
    if (this.heartbeatTimer) clearInterval(this.heartbeatTimer);

    this.heartbeatTimer = setInterval(() => void this.tick(), welcome.heartbeatSeconds * 1000);
    this.heartbeatTimer.unref?.();
    void this.tick();
  }

  /** Exposed for tests: heartbeat (+ metrics when due), rotation and session renewal checks. */
  async tick(): Promise<void> {
    const welcome = this.welcome;

    if (!this.cipher || !welcome) return;

    const now = this.now;
    const withMetrics = now - this.lastMetricsAt >= welcome.metricsSeconds * 1000;

    if (withMetrics) this.lastMetricsAt = now;

    this.send({ t: 'heartbeat', metrics: withMetrics ? await this.deps.metrics.sample(now) : undefined });

    const state = this.deps.getState();

    if (!state.pendingIdentityPrivateKeyPem && now - state.identityCreatedAt >= welcome.rotateAfterSeconds * 1000) {
      await this.requestRotation();
    }

    if (this.cipher?.exhausted || now - this.sessionStartedAt >= NODE_AGENT_MAX_SESSION_AGE_MS) {
      this.logger.log('Renewing session keys');
      this.reconnect();
    }
  }

  private async requestRotation(): Promise<void> {
    const state = this.deps.getState();
    const next = generateSigningKeyPair();

    // Persist first: if the agent dies after the server switched keys, the next connect falls back to this key.
    await this.deps.saveState({ ...state, pendingIdentityPrivateKeyPem: next.privateKeyPem });
    this.send({
      t: 'rotate.request',
      publicKey: next.publicKey,
      signature: signTranscript(next.privateKeyPem, rotationTranscript(state.tenantId, state.nodeId, next.publicKey)),
    });
    this.logger.log('Requested identity key rotation');
  }

  private async onRotateAccepted(publicKey: string): Promise<void> {
    const state = this.deps.getState();

    if (
      !state.pendingIdentityPrivateKeyPem ||
      publicKeyFromPrivatePem(state.pendingIdentityPrivateKeyPem) !== publicKey
    ) {
      this.logger.warn('Ignored rotation confirmation for an unknown key');

      return;
    }

    await this.promotePendingKey();
    const listener = await this.safeRenewListener(true);

    if (listener) this.send({ t: 'listener.update', listener });

    // Authenticate once with the new key so the server can retire the old one.
    this.reconnect();
  }

  private async promotePendingKey(): Promise<void> {
    const state = this.deps.getState();

    if (!state.pendingIdentityPrivateKeyPem) return;

    await this.deps.saveState({
      ...state,
      identityPrivateKeyPem: state.pendingIdentityPrivateKeyPem,
      pendingIdentityPrivateKeyPem: undefined,
      identityCreatedAt: this.now,
    });
    this.logger.log('Identity key rotated');
  }

  private async safeRenewListener(force: boolean): Promise<ListenerInfo | undefined> {
    try {
      return await this.deps.renewListener?.(force);
    } catch (error) {
      this.logger.warn(`Listener unavailable: ${(error as Error).message}`);

      return undefined;
    }
  }

  private send(message: AgentMessage): void {
    if (!this.cipher || !this.socket) return;

    let frames;

    try {
      frames = this.cipher.encryptMessage(message);
    } catch (error) {
      this.logger.error(`Message ${message.t} not sent: ${(error as Error).message}`);

      return;
    }

    for (const frame of frames) {
      this.socket.emit('frame', frame);
    }
  }

  private sendOrKeep(message: AgentMessage & { id: string }): void {
    if (this.cipher && this.socket?.connected !== false) {
      this.send(message);
    } else {
      this.unsentResults.set(message.id, message);
    }
  }

  private reconnect(): void {
    this.clearSession();
    this.socket?.disconnect();

    if (!this.stopped) this.socket?.connect();
  }

  private dropConnection(reason: string): void {
    this.logger.warn(reason);
    this.reconnect();
  }

  private onDisconnect(reason: string): void {
    this.clearSession();
    this.logger.warn(`Disconnected (${reason})`);

    // A server-side disconnect is not retried automatically by socket.io-client.
    if (reason === 'io server disconnect' && !this.stopped) {
      setTimeout(() => this.socket?.connect(), 5_000).unref?.();
    }
  }

  private onConnectError(error: Error): void {
    // Unauthorized with a pending rotated key: the server may already expect the new key.
    if (/unauthori[sz]ed/i.test(error.message) && this.deps.getState().pendingIdentityPrivateKeyPem) {
      this.preferOldKey = !this.preferOldKey;
    }

    this.logger.warn(`Connection failed: ${error.message}`);
  }

  private clearSession(): void {
    this.cipher = null;
    this.handshake = null;
    this.welcome = null;

    if (this.heartbeatTimer) clearInterval(this.heartbeatTimer);
    this.heartbeatTimer = null;
  }
}

/** Serialized size results are kept under (the frame layer refuses messages above 16 MiB). */
export const MAX_RESULT_MESSAGE_BYTES = 12 * 1024 * 1024;

/**
 * Trims stdout / stderr (keeping their beginning) until the JSON-serialized result fits, so escape-heavy output can
 * never make a result unsendable. Exported for tests.
 */
export function fitResultMessage<T extends { stdout: string; stderr: string; truncated: boolean }>(message: T): T {
  let current = message;

  while (Buffer.byteLength(JSON.stringify(current), 'utf8') > MAX_RESULT_MESSAGE_BYTES) {
    const longer = current.stdout.length >= current.stderr.length ? 'stdout' : 'stderr';

    current = {
      ...current,
      [longer]: current[longer].slice(0, Math.floor(current[longer].length / 2)),
      truncated: true,
    };
  }

  return current;
}
