import { NODE_AGENT_MAX_CLOCK_SKEW_MS } from './constants';
import { isRawPublicKey, isSignature, signTranscript, transcript, verifyTranscript } from './crypto';
import { isFreshTimestamp } from './handshake';

const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;
const VERSION_PATTERN = /^[0-9A-Za-z.+-]{1,64}$/;

/**
 * Body of `POST public/node-agent/enroll` (the one-time token travels in a header). The proof binds the new identity
 * key to this enrollment attempt, so a captured body cannot be replayed with another key.
 */
export interface EnrollmentRequest {
  identityPublicKey: string;
  agentVersion: string;
  protocolVersion: number;
  ts: number;
  proof: string;
}

export interface EnrollmentResponse {
  nodeId: string;
  tenantId: string;
  serverPublicKey: string;
}

export function enrollmentTranscript(tenantId: string, identityPublicKey: string, ts: number): Buffer {
  return transcript('enroll', tenantId, identityPublicKey, ts);
}

/** Identity key rotation: the new key signs its own registration for this node. */
export function rotationTranscript(tenantId: string, nodeId: string, newPublicKey: string): Buffer {
  return transcript('rotate', tenantId, nodeId, newPublicKey);
}

export function buildEnrollmentRequest(params: {
  tenantId: string;
  identityPublicKey: string;
  identityPrivateKeyPem: string;
  agentVersion: string;
  protocolVersion: number;
  now?: number;
}): EnrollmentRequest {
  const ts = params.now ?? Date.now();

  return {
    identityPublicKey: params.identityPublicKey,
    agentVersion: params.agentVersion,
    protocolVersion: params.protocolVersion,
    ts,
    proof: signTranscript(
      params.identityPrivateKeyPem,
      enrollmentTranscript(params.tenantId, params.identityPublicKey, ts),
    ),
  };
}

export function isEnrollmentToken(value: unknown): value is string {
  return typeof value === 'string' && TOKEN_PATTERN.test(value);
}

/** Server side: shape, freshness and proof-of-possession check of an untrusted enrollment body. */
export function verifyEnrollmentRequest(raw: unknown, tenantId: string, now = Date.now()): EnrollmentRequest | null {
  const value = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : null;

  if (
    !value ||
    !isRawPublicKey(value['identityPublicKey']) ||
    typeof value['agentVersion'] !== 'string' ||
    !VERSION_PATTERN.test(value['agentVersion']) ||
    typeof value['protocolVersion'] !== 'number' ||
    !Number.isInteger(value['protocolVersion']) ||
    typeof value['ts'] !== 'number' ||
    !isFreshTimestamp(value['ts'], now, NODE_AGENT_MAX_CLOCK_SKEW_MS * 5) ||
    !isSignature(value['proof'])
  ) {
    return null;
  }

  const request: EnrollmentRequest = {
    identityPublicKey: value['identityPublicKey'],
    agentVersion: value['agentVersion'],
    protocolVersion: value['protocolVersion'],
    ts: value['ts'],
    proof: value['proof'],
  };

  return verifyTranscript(
    request.identityPublicKey,
    enrollmentTranscript(tenantId, request.identityPublicKey, request.ts),
    request.proof,
  )
    ? request
    : null;
}
