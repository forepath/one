import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';

import { createEditor, showSection } from '../../testing/editor.testing';
import { McpRuntimeStore } from '../mcp-runtime/mcp-runtime.store';

import { McpSignInButtonComponent } from './mcp-sign-in-button.component';

describe('McpSignInButtonComponent', () => {
  const button = (element: HTMLElement) => element.querySelector('button')!;

  it('starts the sign-in', async () => {
    const { facade } = createEditor({ layer: 'agent' });
    const open = jest.spyOn(window, 'open').mockReturnValue(null);
    const page = await showSection(McpSignInButtonComponent, { entryKey: 'linear' });

    expect(page.element.querySelector('[title="Authenticate"]')).not.toBeNull();
    button(page.element).click();

    expect(facade.startMcpAuth).toHaveBeenCalledWith('client-1', 'agent-1', 'linear');
    open.mockRestore();
  });

  it('is closed for a connected server and while the configuration is being applied', async () => {
    const { facade } = createEditor({ layer: 'agent' });
    const runtime = TestBed.inject(McpRuntimeStore);
    const page = await showSection(McpSignInButtonComponent, { entryKey: 'linear' });

    runtime.configSyncStatus.set('pending');
    await page.settle();
    expect(button(page.element).disabled).toBe(true);
    expect(page.element.querySelector('[title^="Applying"]')).not.toBeNull();

    runtime.configSyncStatus.set('synced');
    facade.listMcpStatuses.mockReturnValue(of({ linear: { name: 'linear', status: 'connected' } }));
    runtime.refreshStatuses();
    await page.settle();
    expect(button(page.element).disabled).toBe(true);
    expect(page.element.querySelector('.bi-check-lg')).not.toBeNull();
  });
});
