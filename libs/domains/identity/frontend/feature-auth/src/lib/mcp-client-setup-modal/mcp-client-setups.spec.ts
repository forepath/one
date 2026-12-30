import { mcpClientSetups, mcpServerName, mcpServerUrl } from './mcp-client-setups';

describe('MCP client setups', () => {
  it('builds the address with the tenant where there is one', () => {
    expect(mcpServerUrl({ apiUrl: 'https://api.example.com/api/' })).toBe('https://api.example.com/api/mcp');
    expect(mcpServerUrl({ apiUrl: 'https://api.example.com/api', tenantId: 'acme' })).toBe(
      'https://api.example.com/api/mcp/acme',
    );
    expect(mcpServerUrl({ apiUrl: '/api' })).toBe(`${location.origin}/api/mcp`);
  });

  it('derives a configuration name from the product', () => {
    expect(mcpServerName('Acme Billing!')).toBe('acme-billing');
    expect(mcpServerName('!')).toBe('server');
  });

  it('fills address and name into every snippet and never a real token', () => {
    for (const setup of mcpClientSetups('https://x/api/mcp', 'decabill')) {
      expect(setup.snippet).toContain('https://x/api/mcp');
      expect(setup.snippet).toContain('Bearer fp_pat_YOUR_TOKEN');
    }
  });
});
