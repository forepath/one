import { NODE_AGENT_FRAME_CHUNK_BYTES } from './constants';
import {
  generateEphemeralKeyPair,
  generateSigningKeyPair,
  publicKeyFingerprint,
  publicKeyFromPrivatePem,
  randomToken,
  safeEqual,
  signTranscript,
  transcript,
  verifyTranscript,
} from './crypto';
import { FrameCipher } from './frame-cipher';
import {
  acceptSession,
  buildConnectAuth,
  completeSession,
  isFreshTimestamp,
  parseConnectAuth,
  verifyConnectAuth,
} from './handshake';

const NODE_ID = '11111111-2222-4333-8444-555555555555';

function establish() {
  const server = generateSigningKeyPair();
  const identity = generateSigningKeyPair();
  const agentEphemeral = generateEphemeralKeyPair();
  const auth = buildConnectAuth({
    tenantId: 'default',
    nodeId: NODE_ID,
    identityPrivateKeyPem: identity.privateKeyPem,
    ephemeral: agentEphemeral,
    nonce: randomToken(16),
  });
  const parsed = parseConnectAuth(JSON.parse(JSON.stringify(auth)));

  if (!parsed) throw new Error('auth did not parse');

  const accepted = acceptSession({
    auth: parsed,
    serverPrivateKeyPem: server.privateKeyPem,
    serverEphemeral: generateEphemeralKeyPair(),
    sessionId: randomToken(16),
  });
  const completed = completeSession({
    auth,
    accept: JSON.parse(JSON.stringify(accepted.accept)),
    agentEphemeral,
    pinnedServerPublicKey: server.publicKey,
  });

  return { server, identity, auth, parsed, accepted, completed, agentEphemeral };
}

describe('crypto primitives', () => {
  it('signs and verifies transcripts and rejects tampering', () => {
    const keys = generateSigningKeyPair();
    const message = transcript('test', 'a', 1);
    const signature = signTranscript(keys.privateKeyPem, message);

    expect(verifyTranscript(keys.publicKey, message, signature)).toBe(true);
    expect(verifyTranscript(keys.publicKey, transcript('test', 'a', 2), signature)).toBe(false);
    expect(verifyTranscript(generateSigningKeyPair().publicKey, message, signature)).toBe(false);
    expect(verifyTranscript('not-a-key', message, signature)).toBe(false);
    expect(verifyTranscript(keys.publicKey, message, 'garbage')).toBe(false);
  });

  it('derives the public key from the private key and fingerprints it', () => {
    const keys = generateSigningKeyPair();

    expect(publicKeyFromPrivatePem(keys.privateKeyPem)).toBe(keys.publicKey);
    expect(publicKeyFingerprint(keys.publicKey)).toMatch(/^sha256:[0-9a-f]{64}$/);
    expect(() => publicKeyFingerprint('x')).toThrow();
  });

  it('separates transcripts by purpose (domain separation)', () => {
    expect(transcript('connect', 'a').equals(transcript('accept', 'a'))).toBe(false);
  });

  it('compares strings in constant time', () => {
    expect(safeEqual('abc', 'abc')).toBe(true);
    expect(safeEqual('abc', 'abd')).toBe(false);
    expect(safeEqual('abc', 'abcd')).toBe(false);
    expect(safeEqual(undefined, 'a')).toBe(false);
  });
});

describe('handshake', () => {
  it('establishes matching session keys on both sides', () => {
    const { accepted, completed } = establish();

    expect(completed.sessionId).toBe(accepted.accept.sessionId);
    expect(completed.keys.agentToServer.equals(accepted.keys.agentToServer)).toBe(true);
    expect(completed.keys.serverToAgent.equals(accepted.keys.serverToAgent)).toBe(true);
    expect(completed.keys.agentToServer.equals(completed.keys.serverToAgent)).toBe(false);
  });

  it('verifies the connect signature against current and previous identity keys only', () => {
    const { parsed, identity } = establish();

    expect(verifyConnectAuth(parsed, [identity.publicKey])).toBe(identity.publicKey);
    expect(verifyConnectAuth(parsed, [generateSigningKeyPair().publicKey, identity.publicKey])).toBe(
      identity.publicKey,
    );
    expect(verifyConnectAuth(parsed, [generateSigningKeyPair().publicKey, null])).toBeNull();
    expect(
      verifyConnectAuth({ ...parsed, nodeId: '11111111-2222-4333-8444-555555555556' }, [identity.publicKey]),
    ).toBeNull();
    expect(
      verifyConnectAuth({ ...parsed, ephemeralKey: generateEphemeralKeyPair().publicKey }, [identity.publicKey]),
    ).toBeNull();
  });

  it('rejects an accept that is not signed by the pinned server key (no man in the middle)', () => {
    const { auth, agentEphemeral } = establish();
    const attacker = generateSigningKeyPair();
    const forged = acceptSession({
      auth,
      serverPrivateKeyPem: attacker.privateKeyPem,
      serverEphemeral: generateEphemeralKeyPair(),
      sessionId: randomToken(16),
    });

    expect(() =>
      completeSession({
        auth,
        accept: forged.accept,
        agentEphemeral,
        pinnedServerPublicKey: establish().server.publicKey,
      }),
    ).toThrow('pinned server key');
  });

  it('rejects malformed accepts and connect auths', () => {
    const { auth, agentEphemeral, server } = establish();

    expect(() =>
      completeSession({ auth, accept: { sessionId: 'x' }, agentEphemeral, pinnedServerPublicKey: server.publicKey }),
    ).toThrow();
    expect(parseConnectAuth(null)).toBeNull();
    expect(parseConnectAuth({ ...auth, nodeId: 'not-a-uuid' })).toBeNull();
    expect(parseConnectAuth({ ...auth, tenantId: '../x y' })).toBeNull();
    expect(parseConnectAuth({ ...auth, signature: 'short' })).toBeNull();
  });

  it('checks timestamp freshness', () => {
    expect(isFreshTimestamp(Date.now())).toBe(true);
    expect(isFreshTimestamp(Date.now() - 120_000)).toBe(false);
    expect(isFreshTimestamp(Date.now() + 120_000)).toBe(false);
  });
});

describe('FrameCipher', () => {
  function pair() {
    const { accepted, completed } = establish();

    return {
      agent: new FrameCipher(completed.sessionId, completed.keys, 'agent'),
      server: new FrameCipher(accepted.accept.sessionId, accepted.keys, 'server'),
    };
  }

  function deliver(from: FrameCipher, to: FrameCipher, message: unknown): unknown {
    let result: unknown;

    for (const frame of from.encryptMessage(message)) {
      result = to.decryptFrame(JSON.parse(JSON.stringify(frame)));
    }

    return result;
  }

  it('round-trips messages in both directions', () => {
    const { agent, server } = pair();

    expect(deliver(agent, server, { t: 'hello', n: 1 })).toEqual({ t: 'hello', n: 1 });
    expect(deliver(server, agent, { t: 'welcome' })).toEqual({ t: 'welcome' });
    expect(deliver(agent, server, { t: 'heartbeat' })).toEqual({ t: 'heartbeat' });
  });

  it('splits and reassembles large messages', () => {
    const { agent, server } = pair();
    const big = { t: 'x', data: 'a'.repeat(NODE_AGENT_FRAME_CHUNK_BYTES * 2 + 17) };
    const frames = agent.encryptMessage(big);

    expect(frames.length).toBe(3);
    expect(frames.map((f) => f.f)).toEqual([0, 0, 1]);
    expect(server.decryptFrame(frames[0])).toBeUndefined();
    expect(server.decryptFrame(frames[1])).toBeUndefined();
    expect(server.decryptFrame(frames[2])).toEqual(big);
  });

  it('rejects tampered, replayed, reordered and cross-direction frames', () => {
    const { agent, server } = pair();
    const [first] = agent.encryptMessage({ t: 'one' });
    const [second] = agent.encryptMessage({ t: 'two' });
    const flipped = Buffer.from(first.d, 'base64url');

    flipped[0] ^= 1;
    const tampered = { ...first, d: flipped.toString('base64url') };

    expect(() => server.decryptFrame(tampered)).toThrow();

    const fresh = pair();
    const [a1] = fresh.agent.encryptMessage({ t: 'one' });
    const [a2] = fresh.agent.encryptMessage({ t: 'two' });

    expect(() => fresh.server.decryptFrame(a2)).toThrow('Out-of-order');
    expect(fresh.server.decryptFrame(a1)).toEqual({ t: 'one' });
    expect(() => fresh.server.decryptFrame(a1)).toThrow('Out-of-order');
    expect(fresh.server.decryptFrame(a2)).toEqual({ t: 'two' });

    // A frame the server itself produced cannot be reflected back to it.
    const reflect = pair();
    const [own] = reflect.server.encryptMessage({ t: 'x' });

    expect(() => reflect.server.decryptFrame(own)).toThrow();
    expect(second.s).toBe(1);
  });

  it('rejects frames of another session', () => {
    const one = pair();
    const two = pair();
    const [frame] = one.agent.encryptMessage({ t: 'x' });

    expect(() => two.server.decryptFrame(frame)).toThrow();
  });

  it('flips the final flag only with a valid tag', () => {
    const { agent, server } = pair();
    const [frame] = agent.encryptMessage({ t: 'x' });

    expect(() => server.decryptFrame({ ...frame, f: 0 })).toThrow();
  });

  it('rejects malformed frames', () => {
    const { server } = pair();

    expect(() => server.decryptFrame(null)).toThrow('Malformed');
    expect(() => server.decryptFrame({ s: 0, f: 1, d: '' })).toThrow('Malformed');
    expect(() => server.decryptFrame({ s: 'x', f: 1, d: 'abc' })).toThrow('Malformed');
  });
});
