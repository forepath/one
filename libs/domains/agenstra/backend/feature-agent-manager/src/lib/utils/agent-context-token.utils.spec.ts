import {
  agentContextTokensEqual,
  assertAgentContextTokenSecretConfiguration,
  deriveAgentContextToken,
  resolveAgentContextTokenSecret,
} from './agent-context-token.utils';

describe('agent-context-token.utils', () => {
  const strongSecret = 'x'.repeat(32);

  it('prefers the dedicated secret and falls back to ENCRYPTION_KEY in development / test', () => {
    const dev = { NODE_ENV: 'development' };

    expect(resolveAgentContextTokenSecret({ ...dev, AGENT_CONTEXT_TOKEN_SECRET: ' s1 ', ENCRYPTION_KEY: 'k' })).toBe(
      's1',
    );
    expect(resolveAgentContextTokenSecret({ ...dev, ENCRYPTION_KEY: 'k' })).toBe('k');
    expect(resolveAgentContextTokenSecret({ NODE_ENV: 'test', ENCRYPTION_KEY: 'k' })).toBe('k');
    expect(resolveAgentContextTokenSecret({ ...dev, AGENT_CONTEXT_TOKEN_SECRET: '  ' })).toBeNull();
    expect(resolveAgentContextTokenSecret(dev)).toBeNull();
  });

  it('requires a strong dedicated secret in production-like environments (no ENCRYPTION_KEY fallback)', () => {
    expect(resolveAgentContextTokenSecret({ NODE_ENV: 'production', ENCRYPTION_KEY: strongSecret })).toBeNull();
    expect(resolveAgentContextTokenSecret({ ENCRYPTION_KEY: strongSecret })).toBeNull();
    expect(resolveAgentContextTokenSecret({ NODE_ENV: 'production', AGENT_CONTEXT_TOKEN_SECRET: 'short' })).toBeNull();
    expect(resolveAgentContextTokenSecret({ NODE_ENV: 'production', AGENT_CONTEXT_TOKEN_SECRET: strongSecret })).toBe(
      strongSecret,
    );
  });

  it('validates the configuration at startup', () => {
    expect(() =>
      assertAgentContextTokenSecretConfiguration({ NODE_ENV: 'production', AGENT_CONTEXT_TOKEN_SECRET: 'short' }),
    ).toThrow(/AGENT_CONTEXT_TOKEN_SECRET must be at least 32 characters/);
    expect(
      assertAgentContextTokenSecretConfiguration({ NODE_ENV: 'production', AGENT_CONTEXT_TOKEN_SECRET: strongSecret }),
    ).toBeNull();
    expect(assertAgentContextTokenSecretConfiguration({ NODE_ENV: 'production', ENCRYPTION_KEY: 'k' })).toMatch(
      /context MCP stays disabled/,
    );
    expect(
      assertAgentContextTokenSecretConfiguration({ NODE_ENV: 'development', AGENT_CONTEXT_TOKEN_SECRET: 'x' }),
    ).toBeNull();
  });

  it('derives stable tokens bound to agent and credential hash', () => {
    const token = deriveAgentContextToken('secret', 'agent-1', 'hash-1');

    expect(token).toBe(deriveAgentContextToken('secret', 'agent-1', 'hash-1'));
    expect(token).not.toBe(deriveAgentContextToken('secret', 'agent-2', 'hash-1'));
    expect(token).not.toBe(deriveAgentContextToken('secret', 'agent-1', 'hash-2'));
    expect(token).not.toBe(deriveAgentContextToken('other', 'agent-1', 'hash-1'));
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });

  it('compares tokens in constant time without throwing on length mismatch', () => {
    expect(agentContextTokensEqual('abc', 'abc')).toBe(true);
    expect(agentContextTokensEqual('abc', 'abd')).toBe(false);
    expect(agentContextTokensEqual('abc', 'abcd')).toBe(false);
  });
});
