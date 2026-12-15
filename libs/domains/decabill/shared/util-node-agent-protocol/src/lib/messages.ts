import { NODE_AGENT_DEFAULT_MAX_OUTPUT_BYTES, NODE_AGENT_MAX_ACTION_TIMEOUT_MS } from './constants';
import { isFingerprint, isRawPublicKey, isSignature, listenerCertificateFingerprint } from './crypto';

/**
 * Messages exchanged inside the encrypted session. Everything that arrives is untrusted: the parsers below accept
 * only the listed shapes (unknown types and fields are dropped) and clamp sizes.
 */

/** Action kinds an agent executes; anything else is refused. */
export const NODE_AGENT_ACTION_KINDS = ['exec', 'agent.update'] as const;
export type NodeAgentActionKind = (typeof NODE_AGENT_ACTION_KINDS)[number];

/**
 * `command`: run through `bash -c` (like an SSH exec). `file`: written to a private runtime file and run through the
 * interpreter of its shebang (whole provisioning / add-on scripts, like the remote cloud-init stub).
 */
export type NodeAgentExecMode = 'command' | 'file';

export interface NodeAgentExecPayload {
  mode: NodeAgentExecMode;
  script: string;
  maxOutputBytes?: number;
}

export interface NodeAgentUpdatePayload {
  version: string;
  sha256: string;
}

export interface HostMetricsSnapshot {
  /** Collection time (epoch ms, agent clock). */
  at: number;
  cpuPercent?: number;
  load1?: number;
  load5?: number;
  load15?: number;
  memoryUsedBytes?: number;
  memoryTotalBytes?: number;
  diskUsedBytes?: number;
  diskTotalBytes?: number;
  /** Cumulative counters since boot (rates are computed server-side). */
  networkRxBytes?: number;
  networkTxBytes?: number;
  uptimeSeconds?: number;
}

export interface HostFacts {
  hostname?: string;
  os?: string;
  kernel?: string;
  arch?: string;
  cpus?: number;
  nodeVersion?: string;
}

export interface ListenerInfo {
  port: number;
  certificateFingerprint: string;
  /**
   * The listener's self-signed certificate (PEM). Decabill uses it as the only trust anchor when it probes the
   * listener, so TLS validation stays on; its fingerprint must equal `certificateFingerprint`.
   */
  certificatePem: string;
}

/* ---------- agent → server ---------- */

export interface AgentHelloMessage {
  t: 'hello';
  agentVersion: string;
  protocolVersion: number;
  facts: HostFacts;
  listener?: ListenerInfo;
}

export interface AgentHeartbeatMessage {
  t: 'heartbeat';
  metrics?: HostMetricsSnapshot;
}

export interface AgentActionStartedMessage {
  t: 'action.started';
  id: string;
}

export interface AgentActionResultMessage {
  t: 'action.result';
  id: string;
  exitCode: number | null;
  stdout: string;
  stderr: string;
  truncated: boolean;
  durationMs: number;
  error?: string;
}

/** Identity key rotation: the new key signs its own registration; the session proves possession of the old key. */
export interface AgentRotateRequestMessage {
  t: 'rotate.request';
  publicKey: string;
  signature: string;
}

export interface AgentListenerUpdateMessage {
  t: 'listener.update';
  listener: ListenerInfo;
}

export type AgentMessage =
  | AgentHelloMessage
  | AgentHeartbeatMessage
  | AgentActionStartedMessage
  | AgentActionResultMessage
  | AgentRotateRequestMessage
  | AgentListenerUpdateMessage;

/* ---------- server → agent ---------- */

export interface ServerWelcomeMessage {
  t: 'welcome';
  nodeId: string;
  serverTime: number;
  heartbeatSeconds: number;
  metricsSeconds: number;
  rotateAfterSeconds: number;
}

export interface ServerActionMessage {
  t: 'action';
  id: string;
  kind: NodeAgentActionKind;
  timeoutMs: number;
  payload: NodeAgentExecPayload | NodeAgentUpdatePayload;
}

export interface ServerRotateAcceptedMessage {
  t: 'rotate.accepted';
  publicKey: string;
}

export interface ServerRevokedMessage {
  t: 'revoked';
}

export type ServerMessage =
  | ServerWelcomeMessage
  | ServerActionMessage
  | ServerRotateAcceptedMessage
  | ServerRevokedMessage;

const ACTION_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const VERSION_PATTERN = /^[0-9A-Za-z.+-]{1,64}$/;
const SHA256_PATTERN = /^[0-9a-f]{64}$/;
const MAX_FACT_CHARS = 256;
const MAX_ERROR_CHARS = 2000;
const MAX_SCRIPT_BYTES = 8 * 1024 * 1024;

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

function finiteNumber(value: unknown, min = 0, max = Number.MAX_SAFE_INTEGER): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max ? value : undefined;
}

function shortString(value: unknown, max = MAX_FACT_CHARS): string | undefined {
  return typeof value === 'string' && value.length > 0 ? value.slice(0, max) : undefined;
}

function isActionId(value: unknown): value is string {
  return typeof value === 'string' && ACTION_ID_PATTERN.test(value);
}

function parseListener(value: unknown): ListenerInfo | undefined {
  const raw = asRecord(value);
  const port = finiteNumber(raw?.['port'], 1, 65535);

  if (!raw || port === undefined || !Number.isInteger(port) || !isFingerprint(raw['certificateFingerprint'])) {
    return undefined;
  }

  const certificatePem = raw['certificatePem'];

  // The certificate must be exactly the one the fingerprint names.
  if (
    typeof certificatePem !== 'string' ||
    listenerCertificateFingerprint(certificatePem) !== raw['certificateFingerprint']
  ) {
    return undefined;
  }

  return { port, certificateFingerprint: raw['certificateFingerprint'], certificatePem };
}

export function parseHostMetrics(value: unknown): HostMetricsSnapshot | undefined {
  const raw = asRecord(value);
  const at = finiteNumber(raw?.['at']);

  if (!raw || at === undefined) {
    return undefined;
  }

  return {
    at,
    cpuPercent: finiteNumber(raw['cpuPercent'], 0, 100),
    load1: finiteNumber(raw['load1'], 0, 1e6),
    load5: finiteNumber(raw['load5'], 0, 1e6),
    load15: finiteNumber(raw['load15'], 0, 1e6),
    memoryUsedBytes: finiteNumber(raw['memoryUsedBytes']),
    memoryTotalBytes: finiteNumber(raw['memoryTotalBytes']),
    diskUsedBytes: finiteNumber(raw['diskUsedBytes']),
    diskTotalBytes: finiteNumber(raw['diskTotalBytes']),
    networkRxBytes: finiteNumber(raw['networkRxBytes']),
    networkTxBytes: finiteNumber(raw['networkTxBytes']),
    uptimeSeconds: finiteNumber(raw['uptimeSeconds']),
  };
}

/** Server side: validates a decrypted agent message. Null for anything not in the protocol. */
export function parseAgentMessage(value: unknown): AgentMessage | null {
  const raw = asRecord(value);

  switch (raw?.['t']) {
    case 'hello': {
      const facts = asRecord(raw['facts']) ?? {};
      const protocolVersion = finiteNumber(raw['protocolVersion'], 1, 1000);
      const agentVersion = raw['agentVersion'];

      if (protocolVersion === undefined || typeof agentVersion !== 'string' || !VERSION_PATTERN.test(agentVersion)) {
        return null;
      }

      return {
        t: 'hello',
        agentVersion,
        protocolVersion,
        facts: {
          hostname: shortString(facts['hostname']),
          os: shortString(facts['os']),
          kernel: shortString(facts['kernel']),
          arch: shortString(facts['arch'], 32),
          cpus: finiteNumber(facts['cpus'], 0, 4096),
          nodeVersion: shortString(facts['nodeVersion'], 32),
        },
        listener: parseListener(raw['listener']),
      };
    }

    case 'heartbeat':
      return { t: 'heartbeat', metrics: parseHostMetrics(raw['metrics']) };
    case 'action.started':
      return isActionId(raw['id']) ? { t: 'action.started', id: raw['id'] } : null;

    case 'action.result': {
      if (!isActionId(raw['id'])) {
        return null;
      }

      const exitCode = raw['exitCode'] === null ? null : finiteNumber(raw['exitCode'], -1000, 1000);

      return {
        t: 'action.result',
        id: raw['id'],
        exitCode: exitCode === undefined ? null : exitCode,
        stdout: typeof raw['stdout'] === 'string' ? raw['stdout'].slice(0, NODE_AGENT_DEFAULT_MAX_OUTPUT_BYTES) : '',
        stderr: typeof raw['stderr'] === 'string' ? raw['stderr'].slice(0, NODE_AGENT_DEFAULT_MAX_OUTPUT_BYTES) : '',
        truncated: raw['truncated'] === true,
        durationMs: finiteNumber(raw['durationMs']) ?? 0,
        error: shortString(raw['error'], MAX_ERROR_CHARS),
      };
    }

    case 'rotate.request':
      return isRawPublicKey(raw['publicKey']) && isSignature(raw['signature'])
        ? { t: 'rotate.request', publicKey: raw['publicKey'], signature: raw['signature'] }
        : null;

    case 'listener.update': {
      const listener = parseListener(raw['listener']);

      return listener ? { t: 'listener.update', listener } : null;
    }

    default:
      return null;
  }
}

/** Agent side: validates a decrypted server message. Null for anything not in the protocol. */
export function parseServerMessage(value: unknown): ServerMessage | null {
  const raw = asRecord(value);

  switch (raw?.['t']) {
    case 'welcome': {
      const heartbeatSeconds = finiteNumber(raw['heartbeatSeconds'], 5, 3600);
      const metricsSeconds = finiteNumber(raw['metricsSeconds'], 10, 86_400);
      const rotateAfterSeconds = finiteNumber(raw['rotateAfterSeconds'], 3600, 365 * 86_400);
      const serverTime = finiteNumber(raw['serverTime']);

      if (
        typeof raw['nodeId'] !== 'string' ||
        heartbeatSeconds === undefined ||
        metricsSeconds === undefined ||
        rotateAfterSeconds === undefined ||
        serverTime === undefined
      ) {
        return null;
      }

      return { t: 'welcome', nodeId: raw['nodeId'], serverTime, heartbeatSeconds, metricsSeconds, rotateAfterSeconds };
    }

    case 'action': {
      const kind = raw['kind'];
      const timeoutMs = finiteNumber(raw['timeoutMs'], 1000, NODE_AGENT_MAX_ACTION_TIMEOUT_MS);
      const payload = asRecord(raw['payload']);

      if (!isActionId(raw['id']) || timeoutMs === undefined || !payload) {
        return null;
      }

      if (kind === 'exec') {
        const mode = payload['mode'];
        const script = payload['script'];

        if ((mode !== 'command' && mode !== 'file') || typeof script !== 'string' || !script) {
          return null;
        }

        if (Buffer.byteLength(script, 'utf8') > MAX_SCRIPT_BYTES) {
          return null;
        }

        return {
          t: 'action',
          id: raw['id'],
          kind,
          timeoutMs,
          payload: {
            mode,
            script,
            maxOutputBytes: finiteNumber(payload['maxOutputBytes'], 1024, NODE_AGENT_DEFAULT_MAX_OUTPUT_BYTES),
          },
        };
      }

      if (kind === 'agent.update') {
        const version = payload['version'];
        const sha256 = payload['sha256'];

        if (
          typeof version !== 'string' ||
          !VERSION_PATTERN.test(version) ||
          typeof sha256 !== 'string' ||
          !SHA256_PATTERN.test(sha256)
        ) {
          return null;
        }

        return { t: 'action', id: raw['id'], kind, timeoutMs, payload: { version, sha256 } };
      }

      return null;
    }

    case 'rotate.accepted':
      return isRawPublicKey(raw['publicKey']) ? { t: 'rotate.accepted', publicKey: raw['publicKey'] } : null;
    case 'revoked':
      return { t: 'revoked' };
    default:
      return null;
  }
}
