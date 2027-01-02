import { createEditor, showSection } from '../../testing/editor.testing';
import type { ConfigMapEntryView } from '../../types/editor.types';

import { McpEntryComponent } from './mcp-entry.component';

const view = (key: string, inherited = false): ConfigMapEntryView => ({
  key,
  inherited,
  summary: '',
  dirty: false,
  deleted: false,
});
const show = (key: string, inherited = false) =>
  showSection(McpEntryComponent, { entryKey: key, entry: view(key, inherited) });

describe('McpEntryComponent', () => {
  it('changes a server that runs in the environment', async () => {
    const { config } = createEditor({ config: { mcp: { servers: { near: { type: 'local', command: ['npx'] } } } } });
    const page = await show('near');

    await page.enter('Command', 'npx\n-y');
    await page.enter('Working directory', '/app');
    await page.enter('Environment', 'A=1');
    await page.enter('Startup timeout (ms)', '7');
    await page.enter('Request timeout (ms)', '8');
    await page.enter('Disabled', true);

    expect(config()).toEqual({
      mcp: {
        servers: {
          near: {
            type: 'local',
            command: ['npx', '-y'],
            cwd: '/app',
            environment: { A: '1' },
            timeout: { startup: 7, request: 8 },
            disabled: true,
          },
        },
      },
    });
    expect(page.isChanged('Command')).toBe(true);
  });

  it('shows other fields for a remote server', async () => {
    const { config } = createEditor({ config: { mcp: { servers: { far: { type: 'local', command: ['x'] } } } } });
    const page = await show('far');

    await page.enter('Type', 'remote');
    await page.enter('URL', 'https://far.example');
    await page.enter('Headers', 'X-A=1');

    expect(config()).toEqual({
      mcp: {
        servers: {
          far: {
            type: 'remote',
            url: 'https://far.example',
            headers: { 'X-A': '1' },
            secretEnv: [],
            secretHeaders: [],
          },
        },
      },
    });
    expect(() => page.row('Command')).toThrow();
    expect(page.element.querySelector('opencode-mcp-oauth-fields')).not.toBeNull();
    expect(page.element.querySelectorAll('opencode-secret-keys')).toHaveLength(2);
  });

  it('does not change what comes from above', async () => {
    createEditor({
      layer: 'agent',
      effective: { mcp: { servers: { up: { type: 'local', command: ['x'] } } } },
      inheritedAdditive: [{ path: '/mcp/servers', keys: ['up'] }],
    });
    const page = await show('up', true);

    expect([page.field('Type').disabled, page.field('Command').disabled]).toEqual([true, true]);
    expect(page.field('Disabled').disabled).toBe(false);
    expect(page.row('Runtime status')).toBeTruthy();
  });
});
