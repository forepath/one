import {
  buildEnrollmentRequest,
  generateSigningKeyPair,
  randomToken,
  sha256Hex,
} from '@forepath/decabill/shared/util-node-agent-protocol';
import { runWithTenantId } from '@forepath/shared/backend';

import { NodeAgentEnrollmentService } from './node-agent-enrollment.service';

const NODE_ID = '11111111-2222-4333-8444-555555555555';

function setup() {
  const server = generateSigningKeyPair();
  const identity = generateSigningKeyPair();
  const token = randomToken(32);
  const awaiting = {
    id: NODE_ID,
    subscriptionItemId: 'item-1',
    enrollmentTokenHash: sha256Hex(token),
    enrollmentExpiresAt: new Date(Date.now() + 60_000),
  };
  const agents = {
    findAwaitingByTokenHash: jest.fn(async (hash: string) => (hash === awaiting.enrollmentTokenHash ? awaiting : null)),
    completeEnrollment: jest.fn(async () => true),
    update: jest.fn(async () => undefined),
    findRecentlyEnrolledByKey: jest.fn(async () => null as unknown),
  };
  const service = new NodeAgentEnrollmentService(
    agents as never,
    { getActive: async () => ({ ...server, fingerprint: 'x' }) } as never,
    { findByIdWithRelations: async () => null } as never,
  );
  const body = buildEnrollmentRequest({
    tenantId: 'default',
    identityPublicKey: identity.publicKey,
    identityPrivateKeyPem: identity.privateKeyPem,
    agentVersion: '6.2.0',
    protocolVersion: 1,
  });
  const enroll = (t: string | undefined, b: unknown = body) => runWithTenantId('default', () => service.enroll(t, b));

  return { server, identity, token, agents, enroll, body };
}

describe('NodeAgentEnrollmentService.enroll', () => {
  it('redeems a valid token once with a proof of possession', async () => {
    const t = setup();

    await expect(t.enroll(t.token)).resolves.toEqual({
      nodeId: NODE_ID,
      tenantId: 'default',
      serverPublicKey: t.server.publicKey,
    });
    expect(t.agents.completeEnrollment).toHaveBeenCalledWith(
      NODE_ID,
      sha256Hex(t.token),
      t.identity.publicKey,
      expect.any(Date),
    );
  });

  it('refuses malformed tokens, unknown tokens, bad proofs and a lost race', async () => {
    const t = setup();

    await expect(t.enroll('short')).resolves.toBeNull();
    await expect(t.enroll(randomToken(32))).resolves.toBeNull();
    await expect(
      t.enroll(t.token, { ...t.body, identityPublicKey: generateSigningKeyPair().publicKey }),
    ).resolves.toBeNull();
    t.agents.completeEnrollment.mockResolvedValueOnce(false);
    await expect(t.enroll(t.token)).resolves.toBeNull();
  });

  it('answers a retry with the same key after a lost response, without granting anything new', async () => {
    const t = setup();

    t.agents.findRecentlyEnrolledByKey.mockResolvedValueOnce({ id: NODE_ID });
    // The token is spent (no awaiting row), but the same identity proves possession again.
    await expect(t.enroll(randomToken(32))).resolves.toEqual({
      nodeId: NODE_ID,
      tenantId: 'default',
      serverPublicKey: t.server.publicKey,
    });
    expect(t.agents.findRecentlyEnrolledByKey).toHaveBeenCalledWith(t.identity.publicKey, expect.any(Date));
    expect(t.agents.completeEnrollment).not.toHaveBeenCalled();
  });
});
