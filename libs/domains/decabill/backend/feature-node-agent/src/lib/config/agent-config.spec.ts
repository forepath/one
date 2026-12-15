import { mkdtemp, readFile, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { generateSigningKeyPair, publicKeyFingerprint } from '@forepath/decabill/shared/util-node-agent-protocol';

import {
  normalizeHttpsUrl,
  parseAgentConfig,
  removeEnrollmentToken,
  resolveAgentPaths,
  writePrivateJson,
} from './agent-config';
import { AgentStateStore, parseAgentState } from './agent-state';

const serverKey = generateSigningKeyPair().publicKey;
const fingerprint = publicKeyFingerprint(serverKey);
const base = { apiBaseUrl: 'https://billing.example.com/api/', tenantId: 'default', serverKeyFingerprint: fingerprint };

describe('parseAgentConfig', () => {
  it('applies defaults (socket URL from the API origin, port 17443, listener on)', () => {
    expect(parseAgentConfig({ ...base, enrollmentToken: 't' }, {})).toEqual({
      apiBaseUrl: 'https://billing.example.com/api',
      socketUrl: 'https://billing.example.com/socket/node-agents',
      tenantId: 'default',
      serverKeyFingerprint: fingerprint,
      enrollmentToken: 't',
      listenPort: 17443,
      listenEnabled: true,
    });
  });

  it('accepts only https (plain http for loopback only with the explicit dev switch)', () => {
    expect(() => parseAgentConfig({ ...base, apiBaseUrl: 'http://billing.example.com/api' }, {})).toThrow('https');
    expect(() => parseAgentConfig({ ...base, apiBaseUrl: 'http://localhost:3200/api' }, {})).toThrow('https');
    expect(
      parseAgentConfig(
        { ...base, apiBaseUrl: 'http://localhost:3200/api' },
        { DECABILL_NODE_AGENT_ALLOW_INSECURE_LOCAL: 'true' },
      ).apiBaseUrl,
    ).toBe('http://localhost:3200/api');
    expect(() =>
      parseAgentConfig(
        { ...base, apiBaseUrl: 'http://evil.example/api' },
        { DECABILL_NODE_AGENT_ALLOW_INSECURE_LOCAL: 'true' },
      ),
    ).toThrow();
  });

  it('takes the node id and the server key only when they are valid and match the fingerprint', () => {
    const nodeId = '11111111-2222-4333-8444-555555555555';

    expect(parseAgentConfig({ ...base, serverPublicKey: serverKey, nodeId: nodeId.toUpperCase() }, {})).toMatchObject({
      serverPublicKey: serverKey,
      nodeId,
    });
    expect(() => parseAgentConfig({ ...base, serverPublicKey: generateSigningKeyPair().publicKey }, {})).toThrow(
      'serverPublicKey',
    );
    expect(() => parseAgentConfig({ ...base, serverPublicKey: 'x' }, {})).toThrow('serverPublicKey');
    expect(() => parseAgentConfig({ ...base, nodeId: '../x' }, {})).toThrow('nodeId');
    expect(parseAgentConfig(base, {})).not.toHaveProperty('nodeId');
  });

  it('rejects invalid tenant, fingerprint and port', () => {
    expect(() => parseAgentConfig({ ...base, tenantId: '../x' }, {})).toThrow('tenantId');
    expect(() => parseAgentConfig({ ...base, serverKeyFingerprint: 'abc' }, {})).toThrow('serverKeyFingerprint');
    expect(() => parseAgentConfig({ ...base, listenPort: 0 }, {})).toThrow('listenPort');
    expect(() => parseAgentConfig({ ...base, listenPort: '17443' }, {})).toThrow('listenPort');
  });

  it('normalizes URLs and refuses credentials, queries and fragments', () => {
    expect(normalizeHttpsUrl('https://a.example/api//')).toBe('https://a.example/api');
    expect(normalizeHttpsUrl('https://u:p@a.example')).toBeNull();
    expect(normalizeHttpsUrl('https://a.example/?x=1')).toBeNull();
    expect(normalizeHttpsUrl('https://a.example/#x')).toBeNull();
    expect(normalizeHttpsUrl('not a url')).toBeNull();
  });

  it('resolves paths from the environment', () => {
    expect(resolveAgentPaths({})).toEqual({
      configFile: '/etc/decabill-node-agent/agent.json',
      stateFile: '/var/lib/decabill-node-agent/state.json',
      stateDir: '/var/lib/decabill-node-agent',
    });
  });
});

describe('private files', () => {
  it('writes 0600 files atomically and strips the spent enrollment token', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'agent-config-'));
    const paths = {
      configFile: join(dir, 'agent.json'),
      stateFile: join(dir, 'state', 'state.json'),
      stateDir: join(dir, 'state'),
    };

    await writeFile(paths.configFile, JSON.stringify({ ...base, enrollmentToken: 'secret' }));
    await removeEnrollmentToken(paths);

    const config = JSON.parse(await readFile(paths.configFile, 'utf8'));

    expect(config.enrollmentToken).toBeUndefined();
    expect(config.tenantId).toBe('default');
    expect((await stat(paths.configFile)).mode & 0o777).toBe(0o600);

    await writePrivateJson(paths.stateFile, { a: 1 });
    expect((await stat(paths.stateFile)).mode & 0o777).toBe(0o600);
  });

  it('round-trips and validates the agent state', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'agent-state-'));
    const store = new AgentStateStore({
      configFile: join(dir, 'a.json'),
      stateFile: join(dir, 'state.json'),
      stateDir: dir,
    });
    const identity = generateSigningKeyPair();
    const state = {
      nodeId: '11111111-2222-4333-8444-555555555555',
      tenantId: 'default',
      serverPublicKey: generateSigningKeyPair().publicKey,
      identityPrivateKeyPem: identity.privateKeyPem,
      identityCreatedAt: 1,
    };

    expect(await store.load()).toBeNull();
    await store.save(state);
    expect(await store.load()).toEqual({ ...state, pendingIdentityPrivateKeyPem: undefined });
    expect(parseAgentState({ ...state, identityPrivateKeyPem: 'garbage' })).toBeNull();
    expect(parseAgentState({ ...state, nodeId: 'x' })).toBeNull();
  });
});
