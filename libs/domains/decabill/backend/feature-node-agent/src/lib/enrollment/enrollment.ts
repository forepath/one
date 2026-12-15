import {
  buildEnrollmentRequest,
  generateSigningKeyPair,
  isRawPublicKey,
  NODE_AGENT_ENROLL_PATH,
  NODE_AGENT_ENROLLMENT_TOKEN_HEADER,
  NODE_AGENT_PROTOCOL_VERSION,
  publicKeyFingerprint,
  safeEqual,
} from '@forepath/decabill/shared/util-node-agent-protocol';

import type { AgentConfig } from '../config/agent-config';
import type { AgentState } from '../config/agent-state';

export type FetchLike = (
  url: string,
  init: RequestInit,
) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;

const ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Thrown when the server refuses the token for good (spent, expired, unknown): retrying cannot help. */
export class EnrollmentRefusedError extends Error {}

/**
 * Enrolls the node: creates the identity key locally (it never leaves the node), proves possession with it and
 * redeems the one-time token. The server must confirm the node id and the server key the installer pinned; the
 * returned state is built from those local values only, never from the response.
 */
export async function enrollNode(params: {
  config: AgentConfig;
  agentVersion: string;
  fetchImpl?: FetchLike;
  now?: () => number;
  /** Identity created (and persisted) before the request, reused on retries so a lost response is harmless. */
  identity?: { publicKey: string; privateKeyPem: string };
}): Promise<AgentState> {
  const { config } = params;
  const fetchImpl = params.fetchImpl ?? (fetch as unknown as FetchLike);
  const now = params.now ?? Date.now;

  if (!config.enrollmentToken) {
    throw new EnrollmentRefusedError('No enrollment token configured and no enrolled identity found');
  }

  if (!config.nodeId || !config.serverPublicKey) {
    throw new EnrollmentRefusedError('The agent config has no node id or server key: reinstall the agent');
  }

  const { nodeId, serverPublicKey } = config;

  const identity = params.identity ?? generateSigningKeyPair();
  const body = buildEnrollmentRequest({
    tenantId: config.tenantId,
    identityPublicKey: identity.publicKey,
    identityPrivateKeyPem: identity.privateKeyPem,
    agentVersion: params.agentVersion,
    protocolVersion: NODE_AGENT_PROTOCOL_VERSION,
    now: now(),
  });
  const response = await fetchImpl(`${config.apiBaseUrl}/${NODE_AGENT_ENROLL_PATH}`, {
    method: 'POST',
    redirect: 'error',
    headers: {
      'content-type': 'application/json',
      'x-tenant': config.tenantId,
      [NODE_AGENT_ENROLLMENT_TOKEN_HEADER]: config.enrollmentToken,
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(30_000),
  });

  if (response.status === 404 || response.status === 403 || response.status === 410) {
    throw new EnrollmentRefusedError(`Enrollment refused (HTTP ${response.status})`);
  }

  if (!response.ok) {
    throw new Error(`Enrollment failed (HTTP ${response.status})`);
  }

  const result = (await response.json()) as Record<string, unknown>;

  if (
    typeof result['nodeId'] !== 'string' ||
    !ID_PATTERN.test(result['nodeId']) ||
    result['tenantId'] !== config.tenantId ||
    !isRawPublicKey(result['serverPublicKey'])
  ) {
    throw new Error('Malformed enrollment response');
  }

  if (
    !safeEqual(result['serverPublicKey'], serverPublicKey) ||
    !safeEqual(publicKeyFingerprint(serverPublicKey), config.serverKeyFingerprint)
  ) {
    throw new EnrollmentRefusedError('Server key does not match the pinned key');
  }

  if (result['nodeId'].toLowerCase() !== nodeId) {
    throw new EnrollmentRefusedError('The server enrolled another node id than the installer configured');
  }

  return {
    nodeId,
    tenantId: config.tenantId,
    serverPublicKey,
    identityPrivateKeyPem: identity.privateKeyPem,
    identityCreatedAt: now(),
  };
}
