import { checkControllerRegistrations } from '@forepath/agenstra/backend/feature-agent-controller';
import { RequestMethod } from '@nestjs/common';

import { CONTRIBUTORS } from './contributors';
import { getBrowserPageGlobalPrefixExcludes, getHtmlPathPatterns } from './html-routes';

describe('pages of contributors', () => {
  const registrations = checkControllerRegistrations(CONTRIBUTORS);
  const isPage = (path: string) => getHtmlPathPatterns(registrations).some((pattern) => pattern.test(path));

  it('contain the page after the sign-in to an MCP server', () => {
    expect(isPage('/clients/c1/agents/a1/opencode/mcp/github/oauth/callback')).toBe(true);
    expect(isPage('/clients/c1/agents/a1/opencode/mcp/x/oauth/callback/')).toBe(true);
    expect(getBrowserPageGlobalPrefixExcludes(registrations)).toEqual([
      { path: 'clients/:clientId/agents/:agentId/opencode/mcp/:name/oauth/callback', method: RequestMethod.GET },
    ]);
  });

  it('contain no routes of the API and no other paths', () => {
    expect(isPage('/api/clients/c1/agents/a1/opencode/mcp/x/oauth/callback')).toBe(false);
    expect(isPage('/clients/c1/agents/a1/opencode/mcp/x/oauth/start')).toBe(false);
    expect(isPage('/clients/c1/agents/a1/files/oauth/callback')).toBe(false);
  });
});
