import { createEditor, showSection } from '../../testing/editor.testing';

import { McpSectionComponent } from './mcp-section.component';

const SERVERS = { mcp: { servers: { near: { type: 'local', command: ['npx'] } } } };

describe('McpSectionComponent', () => {
  it('changes timeouts and lists', async () => {
    const { config } = createEditor();
    const page = await showSection(McpSectionComponent);

    await page.enter('#agentConfigMcpStartup', '5');
    await page.enter('#agentConfigMcpRequest', '9');
    await page.enter('#agentConfigMcpAllow', 'io.example/files');
    await page.press('Add “custom”', 0);

    expect(config()).toMatchObject({ mcp: { timeout: { startup: 5, request: 9 } } });
    expect((config()['mcp_allow'] as string[])[0]).toBe('io.example/files');
    expect(config()['mcp_allow']).toHaveLength(2);
    expect(page.buttons('Add “custom”')[0].disabled).toBe(true);
  });

  it('adds a server of its own, opens it and removes it', async () => {
    const { config } = createEditor();
    const page = await showSection(McpSectionComponent);

    await page.press('Custom MCP server');
    await page.enter('#agentConfigCustomMcp', 'mine');
    await page.press('Add');
    expect(config()).toMatchObject({ mcp: { servers: { mine: { type: 'local' } } } });
    expect(page.element.querySelector('opencode-mcp-entry')).not.toBeNull();

    await page.press('Remove');
    expect(config()).toEqual({});
  });

  it.each([
    ['agent', 1],
    ['workspace', 0],
  ] as const)('offers the sign-in on the level "%s" %i times', async (layer, count) => {
    createEditor({ layer, config: SERVERS });
    const page = await showSection(McpSectionComponent);

    expect(page.element.querySelectorAll('opencode-mcp-sign-in-button')).toHaveLength(count);
  });

  it('has nothing to add where a level above locks the servers', async () => {
    createEditor({
      layer: 'agent',
      effective: SERVERS,
      lockedPaths: ['/mcp/servers', '/mcp_allow', '/mcp_deny', '/mcp'],
    });
    const page = await showSection(McpSectionComponent);

    expect(page.element.querySelector('#agentConfigBuiltinMcp')).toBeNull();
    expect(page.buttons('Add “custom”')).toHaveLength(0);
    expect(page.text).toContain('near');
  });
});
