import { NODE_AGENT_MAX_CLOCK_SKEW_MS, NODE_AGENT_PROTOCOL_VERSION } from './constants';
import {
  computeSharedSecret,
  deriveSessionKeys,
  isRawPublicKey,
  isSignature,
  signTranscript,
  transcript,
  verifyTranscript,
  type EphemeralKeyPair,
  type SessionKeys,
} from './crypto';

const NONCE_PATTERN = /^[A-Za-z0-9_-]{22,64}$/;
const ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TENANT_PATTERN = /^[A-Za-z0-9_.-]{1,64}$/;

/**
 * Socket.IO handshake `auth` of an agent: proves possession of the node identity key (Ed25519) and offers the agent's
 * ephemeral X25519 key, so the session is established in the connect round trip.
 */
export interface AgentConnectAuth {
  v: number;
  tenantId: string;
  nodeId: string;
  /** Unix epoch milliseconds. */
  ts: number;
  nonce: string;
  ephemeralKey: string;
  signature: string;
}

/** First event of the server on a verified connection: its ephemeral key, signed with the tenant server key. */
export interface ServerSessionAccept {
  sessionId: string;
  ephemeralKey: string;
  signature: string;
}

export function connectTranscript(auth: Omit<AgentConnectAuth, 'signature' | 'v'> & { v?: number }): Buffer {
  return transcript(
    'connect',
    auth.v ?? NODE_AGENT_PROTOCOL_VERSION,
    auth.tenantId,
    auth.nodeId,
    auth.ts,
    auth.nonce,
    auth.ephemeralKey,
  );
}

export function acceptTranscript(params: {
  tenantId: string;
  nodeId: string;
  nonce: string;
  agentEphemeralKey: string;
  serverEphemeralKey: string;
  sessionId: string;
}): Buffer {
  return transcript(
    'accept',
    params.tenantId,
    params.nodeId,
    params.nonce,
    params.agentEphemeralKey,
    params.serverEphemeralKey,
    params.sessionId,
  );
}

export function buildConnectAuth(params: {
  tenantId: string;
  nodeId: string;
  identityPrivateKeyPem: string;
  ephemeral: EphemeralKeyPair;
  nonce: string;
  now?: number;
}): AgentConnectAuth {
  const unsigned = {
    v: NODE_AGENT_PROTOCOL_VERSION,
    tenantId: params.tenantId,
    nodeId: params.nodeId,
    ts: params.now ?? Date.now(),
    nonce: params.nonce,
    ephemeralKey: params.ephemeral.publicKey,
  };

  return { ...unsigned, signature: signTranscript(params.identityPrivateKeyPem, connectTranscript(unsigned)) };
}

/** Shape check of untrusted handshake auth (no signature check yet). */
export function parseConnectAuth(raw: unknown): AgentConnectAuth | null {
  if (!raw || typeof raw !== 'object') {
    return null;
  }

  const value = raw as Record<string, unknown>;

  if (
    typeof value['v'] !== 'number' ||
    !Number.isInteger(value['v']) ||
    typeof value['tenantId'] !== 'string' ||
    !TENANT_PATTERN.test(value['tenantId']) ||
    typeof value['nodeId'] !== 'string' ||
    !ID_PATTERN.test(value['nodeId']) ||
    typeof value['ts'] !== 'number' ||
    !Number.isFinite(value['ts']) ||
    typeof value['nonce'] !== 'string' ||
    !NONCE_PATTERN.test(value['nonce']) ||
    !isRawPublicKey(value['ephemeralKey']) ||
    !isSignature(value['signature'])
  ) {
    return null;
  }

  return {
    v: value['v'],
    tenantId: value['tenantId'],
    nodeId: value['nodeId'].toLowerCase(),
    ts: value['ts'],
    nonce: value['nonce'],
    ephemeralKey: value['ephemeralKey'],
    signature: value['signature'],
  };
}

export function isFreshTimestamp(ts: number, now = Date.now(), maxSkewMs = NODE_AGENT_MAX_CLOCK_SKEW_MS): boolean {
  return Math.abs(now - ts) <= maxSkewMs;
}

/** Signature check against every currently accepted identity key (current + previous during a rotation). */
export function verifyConnectAuth(
  auth: AgentConnectAuth,
  acceptedIdentityKeys: Array<string | null | undefined>,
): string | null {
  const message = connectTranscript(auth);

  for (const key of acceptedIdentityKeys) {
    if (key && verifyTranscript(key, message, auth.signature)) {
      return key;
    }
  }

  return null;
}

/** Server side: signs the accept, derives the session keys. */
export function acceptSession(params: {
  auth: AgentConnectAuth;
  serverPrivateKeyPem: string;
  serverEphemeral: EphemeralKeyPair;
  sessionId: string;
}): { accept: ServerSessionAccept; keys: SessionKeys } {
  const { auth, serverEphemeral, sessionId } = params;
  const acceptBytes = acceptTranscript({
    tenantId: auth.tenantId,
    nodeId: auth.nodeId,
    nonce: auth.nonce,
    agentEphemeralKey: auth.ephemeralKey,
    serverEphemeralKey: serverEphemeral.publicKey,
    sessionId,
  });
  const shared = computeSharedSecret(serverEphemeral.privateKey, auth.ephemeralKey);

  return {
    accept: {
      sessionId,
      ephemeralKey: serverEphemeral.publicKey,
      signature: signTranscript(params.serverPrivateKeyPem, acceptBytes),
    },
    keys: deriveSessionKeys(shared, Buffer.concat([connectTranscript(auth), acceptBytes])),
  };
}

/** Agent side: verifies the server's accept with the pinned server key and derives the session keys. */
export function completeSession(params: {
  auth: AgentConnectAuth;
  accept: unknown;
  agentEphemeral: EphemeralKeyPair;
  pinnedServerPublicKey: string;
}): { sessionId: string; keys: SessionKeys } {
  const accept = params.accept as Partial<ServerSessionAccept> | null;

  if (
    !accept ||
    typeof accept.sessionId !== 'string' ||
    !NONCE_PATTERN.test(accept.sessionId) ||
    !isRawPublicKey(accept.ephemeralKey) ||
    !isSignature(accept.signature)
  ) {
    throw new Error('Malformed session accept');
  }

  const acceptBytes = acceptTranscript({
    tenantId: params.auth.tenantId,
    nodeId: params.auth.nodeId,
    nonce: params.auth.nonce,
    agentEphemeralKey: params.auth.ephemeralKey,
    serverEphemeralKey: accept.ephemeralKey,
    sessionId: accept.sessionId,
  });

  if (!verifyTranscript(params.pinnedServerPublicKey, acceptBytes, accept.signature)) {
    throw new Error('Session accept is not signed by the pinned server key');
  }

  const shared = computeSharedSecret(params.agentEphemeral.privateKey, accept.ephemeralKey);

  return {
    sessionId: accept.sessionId,
    keys: deriveSessionKeys(shared, Buffer.concat([connectTranscript(params.auth), acceptBytes])),
  };
}
