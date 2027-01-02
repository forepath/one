import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';

import { createEditor, showSection } from '../../testing/editor.testing';
import { McpRuntimeStore } from '../mcp-runtime/mcp-runtime.store';

import { McpRuntimeStatusComponent } from './mcp-runtime-status.component';

describe('McpRuntimeStatusComponent', () => {
  it('shows the state and completes a sign-in that was started here', async () => {
    const { facade } = createEditor({ layer: 'agent' });
    const runtime = TestBed.inject(McpRuntimeStore);
    const page = await showSection(McpRuntimeStatusComponent, { entryKey: 'linear' });

    expect(page.text).toContain('Unknown');
    expect(page.buttons('Complete authentication')).toHaveLength(0);

    runtime.mcpAuthPasteKey.set('linear');
    await page.settle();
    await page.enter('Runtime status', 'http://localhost/callback?code=c&state=s');
    facade.listMcpStatuses.mockReturnValue(of({ linear: { name: 'linear', status: 'connected' } }));
    await page.press('Complete authentication');

    expect(facade.completeMcpAuth).toHaveBeenCalled();
    expect(page.text).toContain('Connected');
    expect(page.buttons('Complete authentication')).toHaveLength(0);
  });

  it('shows errors and that the configuration is being applied', async () => {
    createEditor({ layer: 'agent' });
    const runtime = TestBed.inject(McpRuntimeStore);

    runtime.mcpAuthError.set('Wrong state');
    runtime.configSyncStatus.set('pending');
    const page = await showSection(McpRuntimeStatusComponent, { entryKey: 'linear' });

    expect(page.text).toContain('Wrong state');
    expect(page.text).toContain('Applying the configuration');
  });
});
