import { MCP_OAUTH_CALLBACK_HTML_PATH_PATTERN as pattern } from './html-routes';

describe('MCP_OAUTH_CALLBACK_HTML_PATH_PATTERN', () => {
  it('matches the MCP OAuth callback path', () => {
    expect(pattern.test('/clients/c1/agents/a1/opencode/mcp/github/oauth/callback')).toBe(true);
    expect(pattern.test('/clients/c1/agents/a1/opencode/mcp/x/oauth/callback/')).toBe(true);
  });

  it('does not match API routes or other paths', () => {
    expect(pattern.test('/api/clients/c1/agents/a1/opencode/mcp/x/oauth/callback')).toBe(false);
    expect(pattern.test('/clients/c1/agents/a1/opencode/mcp/x/oauth/start')).toBe(false);
    expect(pattern.test('/clients/c1/agents/a1/files/oauth/callback')).toBe(false);
  });
});
