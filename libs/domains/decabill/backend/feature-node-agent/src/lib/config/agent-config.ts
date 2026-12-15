import { chmod, mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

import {
  isFingerprint,
  isRawPublicKey,
  NODE_AGENT_CONFIG_DIR,
  NODE_AGENT_DEFAULT_LISTEN_PORT,
  NODE_AGENT_SOCKET_NAMESPACE,
  NODE_AGENT_STATE_DIR,
  publicKeyFingerprint,
  safeEqual,
} from '@forepath/decabill/shared/util-node-agent-protocol';

/** Written by the installer (cloud-init); the enrollment token is removed once the agent enrolled. */
export interface AgentConfig {
  /** Public billing API base incl. the global prefix, e.g. `https://billing.example.com/api` (https only). */
  apiBaseUrl: string;
  /** Socket.IO namespace URL; default `<origin of apiBaseUrl>/socket/node-agents`. */
  socketUrl: string;
  tenantId: string;
  /** `sha256:<hex>` of the tenant server signing key, pinned at install time. */
  serverKeyFingerprint: string;
  /**
   * The server signing key itself (raw, base64url) and the node id the enrollment token belongs to, both written by
   * the installer. Enrollment only checks that the server confirms them; the agent keeps its own values.
   */
  serverPublicKey?: string;
  nodeId?: string;
  enrollmentToken?: string;
  listenPort: number;
  listenEnabled: boolean;
}

export interface AgentPaths {
  configFile: string;
  stateFile: string;
  stateDir: string;
}

export function resolveAgentPaths(env: NodeJS.ProcessEnv = process.env): AgentPaths {
  const configDir = env['DECABILL_NODE_AGENT_CONFIG_DIR']?.trim() || NODE_AGENT_CONFIG_DIR;
  const stateDir = env['DECABILL_NODE_AGENT_STATE_DIR']?.trim() || NODE_AGENT_STATE_DIR;

  return { configFile: join(configDir, 'agent.json'), stateFile: join(stateDir, 'state.json'), stateDir };
}

const TENANT_PATTERN = /^[A-Za-z0-9_.-]{1,64}$/;
const ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** https URL without credentials, query or fragment; trailing slashes removed. Null for anything else. */
export function normalizeHttpsUrl(raw: unknown, allowInsecureLocal = false): string | null {
  if (typeof raw !== 'string' || !raw.trim()) {
    return null;
  }

  let url: URL;

  try {
    url = new URL(raw.trim());
  } catch {
    return null;
  }

  const insecureAllowed =
    allowInsecureLocal && url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);

  if ((url.protocol !== 'https:' && !insecureAllowed) || url.username || url.password || url.search || url.hash) {
    return null;
  }

  return `${url.origin}${url.pathname.replace(/\/+$/, '')}`;
}

/** Optional server key of the installer config: when present it must be valid and match the pinned fingerprint. */
function parsePinnedServerKey(raw: unknown, fingerprint: string): string | undefined {
  if (raw === undefined) return undefined;

  if (!isRawPublicKey(raw) || !safeEqual(publicKeyFingerprint(raw), fingerprint)) {
    throw new Error('Agent config: serverPublicKey does not match serverKeyFingerprint');
  }

  return raw;
}

/** Optional node id of the installer config (lower case). */
function parseNodeId(raw: unknown): string | undefined {
  if (raw === undefined) return undefined;

  if (typeof raw !== 'string' || !ID_PATTERN.test(raw)) {
    throw new Error('Agent config: invalid nodeId');
  }

  return raw.toLowerCase();
}

/**
 * Validates the installer config. Plain http is accepted only for loopback hosts and only when
 * `DECABILL_NODE_AGENT_ALLOW_INSECURE_LOCAL=true` (local development).
 */
export function parseAgentConfig(raw: unknown, env: NodeJS.ProcessEnv = process.env): AgentConfig {
  const value = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const allowInsecureLocal = env['DECABILL_NODE_AGENT_ALLOW_INSECURE_LOCAL'] === 'true';
  const apiBaseUrl = normalizeHttpsUrl(value['apiBaseUrl'], allowInsecureLocal);

  if (!apiBaseUrl) {
    throw new Error('Agent config: apiBaseUrl must be an https URL');
  }

  const socketUrl =
    value['socketUrl'] === undefined || value['socketUrl'] === null || value['socketUrl'] === ''
      ? `${new URL(apiBaseUrl).origin}/${NODE_AGENT_SOCKET_NAMESPACE}`
      : normalizeHttpsUrl(value['socketUrl'], allowInsecureLocal);

  if (!socketUrl) {
    throw new Error('Agent config: socketUrl must be an https URL');
  }

  const tenantId = value['tenantId'];

  if (typeof tenantId !== 'string' || !TENANT_PATTERN.test(tenantId)) {
    throw new Error('Agent config: invalid tenantId');
  }

  if (!isFingerprint(value['serverKeyFingerprint'])) {
    throw new Error('Agent config: invalid serverKeyFingerprint');
  }

  const port = value['listenPort'] === undefined ? NODE_AGENT_DEFAULT_LISTEN_PORT : value['listenPort'];

  if (typeof port !== 'number' || !Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('Agent config: invalid listenPort');
  }

  const serverPublicKey = parsePinnedServerKey(value['serverPublicKey'], value['serverKeyFingerprint']);
  const nodeId = parseNodeId(value['nodeId']);

  const token = value['enrollmentToken'];

  return {
    apiBaseUrl,
    socketUrl,
    tenantId,
    serverKeyFingerprint: value['serverKeyFingerprint'],
    ...(serverPublicKey ? { serverPublicKey } : {}),
    ...(nodeId ? { nodeId } : {}),
    enrollmentToken: typeof token === 'string' && token ? token : undefined,
    listenPort: port,
    listenEnabled: value['listenEnabled'] !== false,
  };
}

export async function readJsonFile(path: string): Promise<unknown> {
  return JSON.parse(await readFile(path, 'utf8')) as unknown;
}

/** Atomic private write: temp file (0600) in the same directory, then rename. */
export async function writePrivateJson(path: string, value: unknown): Promise<void> {
  await mkdir(dirname(path), { recursive: true, mode: 0o700 });
  const temp = `${path}.${process.pid}.tmp`;

  await writeFile(temp, `${JSON.stringify(value, null, 2)}\n`, { mode: 0o600 });
  await chmod(temp, 0o600);
  await rename(temp, path);
}

export async function loadAgentConfig(paths: AgentPaths, env: NodeJS.ProcessEnv = process.env): Promise<AgentConfig> {
  return parseAgentConfig(await readJsonFile(paths.configFile), env);
}

/** Removes the (spent) enrollment token from the config file, keeping everything else. */
export async function removeEnrollmentToken(paths: AgentPaths): Promise<void> {
  const raw = (await readJsonFile(paths.configFile)) as Record<string, unknown>;

  if (!('enrollmentToken' in raw)) {
    return;
  }

  delete raw['enrollmentToken'];
  await writePrivateJson(paths.configFile, raw);
}
