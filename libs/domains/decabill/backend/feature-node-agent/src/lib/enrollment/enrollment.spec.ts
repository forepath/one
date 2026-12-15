import {
  generateSigningKeyPair,
  NODE_AGENT_ENROLLMENT_TOKEN_HEADER,
  publicKeyFingerprint,
  verifyEnrollmentRequest,
} from '@forepath/decabill/shared/util-node-agent-protocol';

import type { AgentConfig } from '../config/agent-config';

import { enrollNode, EnrollmentRefusedError, type FetchLike } from './enrollment';

const server = generateSigningKeyPair();
const NODE_ID = '11111111-2222-4333-8444-555555555555';
const config: AgentConfig = {
  apiBaseUrl: 'https://billing.example.com/api',
  socketUrl: 'https://billing.example.com/socket/node-agents',
  tenantId: 'default',
  serverKeyFingerprint: publicKeyFingerprint(server.publicKey),
  serverPublicKey: server.publicKey,
  nodeId: NODE_ID,
  enrollmentToken: 'a'.repeat(43),
  listenPort: 17443,
  listenEnabled: true,
};

function respond(status: number, body: unknown): jest.MockedFunction<FetchLike> {
  return jest.fn(async (_url: string, _init: RequestInit) => ({
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  }));
}

describe('enrollNode', () => {
  it('sends a proof of possession with the token in a header and stores the pinned server key', async () => {
    const fetchImpl = respond(200, { nodeId: NODE_ID, tenantId: 'default', serverPublicKey: server.publicKey });
    const state = await enrollNode({ config, agentVersion: '6.2.0', fetchImpl });
    const [url, init] = fetchImpl.mock.calls[0];
    const headers = init.headers as Record<string, string>;

    expect(url).toBe('https://billing.example.com/api/public/node-agent/enroll');
    expect(init.redirect).toBe('error');
    expect(headers[NODE_AGENT_ENROLLMENT_TOKEN_HEADER]).toBe(config.enrollmentToken);
    expect(url).not.toContain(config.enrollmentToken);
    expect(verifyEnrollmentRequest(JSON.parse(init.body as string), 'default')).not.toBeNull();
    expect(state).toMatchObject({ nodeId: NODE_ID, tenantId: 'default', serverPublicKey: server.publicKey });
  });

  it('refuses a server key that does not match the pinned fingerprint', async () => {
    const fetchImpl = respond(200, {
      nodeId: NODE_ID,
      tenantId: 'default',
      serverPublicKey: generateSigningKeyPair().publicKey,
    });

    await expect(enrollNode({ config, agentVersion: '6.2.0', fetchImpl })).rejects.toBeInstanceOf(
      EnrollmentRefusedError,
    );
  });

  it('refuses a node id other than the one the installer configured (also accepts upper case ids)', async () => {
    const other = respond(200, {
      nodeId: '99999999-2222-4333-8444-555555555555',
      tenantId: 'default',
      serverPublicKey: server.publicKey,
    });

    await expect(enrollNode({ config, agentVersion: '1', fetchImpl: other })).rejects.toThrow('another node id');

    const upper = respond(200, {
      nodeId: NODE_ID.toUpperCase(),
      tenantId: 'default',
      serverPublicKey: server.publicKey,
    });

    expect((await enrollNode({ config, agentVersion: '1', fetchImpl: upper })).nodeId).toBe(NODE_ID);
  });

  it('needs the node id and server key from the installer', async () => {
    const fetchImpl = respond(200, { nodeId: NODE_ID, tenantId: 'default', serverPublicKey: server.publicKey });

    await expect(
      enrollNode({ config: { ...config, nodeId: undefined }, agentVersion: '1', fetchImpl }),
    ).rejects.toBeInstanceOf(EnrollmentRefusedError);
    await expect(
      enrollNode({ config: { ...config, serverPublicKey: undefined }, agentVersion: '1', fetchImpl }),
    ).rejects.toBeInstanceOf(EnrollmentRefusedError);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('treats 404 as a final refusal and 5xx as retryable', async () => {
    await expect(enrollNode({ config, agentVersion: '1', fetchImpl: respond(404, {}) })).rejects.toBeInstanceOf(
      EnrollmentRefusedError,
    );
    await expect(enrollNode({ config, agentVersion: '1', fetchImpl: respond(503, {}) })).rejects.not.toBeInstanceOf(
      EnrollmentRefusedError,
    );
  });

  it('rejects malformed responses and a tenant switch', async () => {
    await expect(
      enrollNode({
        config,
        agentVersion: '1',
        fetchImpl: respond(200, { nodeId: 'x', tenantId: 'default', serverPublicKey: server.publicKey }),
      }),
    ).rejects.toThrow('Malformed');
    await expect(
      enrollNode({
        config,
        agentVersion: '1',
        fetchImpl: respond(200, { nodeId: NODE_ID, tenantId: 'other', serverPublicKey: server.publicKey }),
      }),
    ).rejects.toThrow('Malformed');
  });

  it('needs a token', async () => {
    await expect(
      enrollNode({ config: { ...config, enrollmentToken: undefined }, agentVersion: '1' }),
    ).rejects.toBeInstanceOf(EnrollmentRefusedError);
  });
});
