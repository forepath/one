import { isSignature, signTranscript, transcript, verifyTranscript } from './crypto';
import { isFreshTimestamp } from './handshake';

const NONCE_PATTERN = /^[A-Za-z0-9_-]{22,64}$/;

/**
 * Reachability probe of the agent's TLS listener: Decabill signs a challenge with the tenant server key, the agent
 * answers it signed with its identity key. TLS itself uses a self-signed certificate whose fingerprint the agent
 * registered over the authenticated session (pinned by Decabill), so no public CA is involved.
 */
export interface ProbeChallenge {
  ts: number;
  nonce: string;
  signature: string;
}

export interface ProbeAnswer {
  nodeId: string;
  ts: number;
  nonce: string;
  signature: string;
}

export function probeChallengeTranscript(tenantId: string, nodeId: string, ts: number, nonce: string): Buffer {
  return transcript('probe', tenantId, nodeId, ts, nonce);
}

export function probeAnswerTranscript(tenantId: string, nodeId: string, ts: number, nonce: string): Buffer {
  return transcript('probe-answer', tenantId, nodeId, ts, nonce);
}

/** Header value: `<ts>.<nonce>.<signature>`. */
export function encodeProbeChallenge(challenge: ProbeChallenge): string {
  return `${challenge.ts}.${challenge.nonce}.${challenge.signature}`;
}

export function decodeProbeChallenge(header: string | undefined | null): ProbeChallenge | null {
  if (!header || header.length > 256) {
    return null;
  }

  const [ts, nonce, signature, extra] = header.split('.');
  const parsedTs = Number(ts);

  if (
    extra !== undefined ||
    !Number.isSafeInteger(parsedTs) ||
    !NONCE_PATTERN.test(nonce ?? '') ||
    !isSignature(signature)
  ) {
    return null;
  }

  return { ts: parsedTs, nonce: nonce as string, signature: signature as string };
}

export function signProbeChallenge(params: {
  tenantId: string;
  nodeId: string;
  serverPrivateKeyPem: string;
  nonce: string;
  now?: number;
}): ProbeChallenge {
  const ts = params.now ?? Date.now();

  return {
    ts,
    nonce: params.nonce,
    signature: signTranscript(
      params.serverPrivateKeyPem,
      probeChallengeTranscript(params.tenantId, params.nodeId, ts, params.nonce),
    ),
  };
}

export function verifyProbeChallenge(params: {
  challenge: ProbeChallenge;
  tenantId: string;
  nodeId: string;
  serverPublicKey: string;
  now?: number;
}): boolean {
  const { challenge } = params;

  return (
    isFreshTimestamp(challenge.ts, params.now) &&
    verifyTranscript(
      params.serverPublicKey,
      probeChallengeTranscript(params.tenantId, params.nodeId, challenge.ts, challenge.nonce),
      challenge.signature,
    )
  );
}

export function answerProbe(params: {
  challenge: ProbeChallenge;
  tenantId: string;
  nodeId: string;
  identityPrivateKeyPem: string;
}): ProbeAnswer {
  const { challenge } = params;

  return {
    nodeId: params.nodeId,
    ts: challenge.ts,
    nonce: challenge.nonce,
    signature: signTranscript(
      params.identityPrivateKeyPem,
      probeAnswerTranscript(params.tenantId, params.nodeId, challenge.ts, challenge.nonce),
    ),
  };
}

export function verifyProbeAnswer(params: {
  answer: unknown;
  challenge: ProbeChallenge;
  tenantId: string;
  nodeId: string;
  identityPublicKeys: Array<string | null | undefined>;
}): boolean {
  const answer = params.answer as Partial<ProbeAnswer> | null;

  if (
    !answer ||
    answer.nodeId !== params.nodeId ||
    answer.ts !== params.challenge.ts ||
    answer.nonce !== params.challenge.nonce ||
    !isSignature(answer.signature)
  ) {
    return false;
  }

  const message = probeAnswerTranscript(params.tenantId, params.nodeId, params.challenge.ts, params.challenge.nonce);

  return params.identityPublicKeys.some((key) => !!key && verifyTranscript(key, message, answer.signature as string));
}
