import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';

import { createEditor } from '../../testing/editor.testing';

import { McpRuntimeStore } from './mcp-runtime.store';

const open = (options: Parameters<typeof createEditor>[0] = {}) => ({
  ...createEditor({ layer: 'agent', ...options }),
  runtime: TestBed.inject(McpRuntimeStore),
});
const connected = { linear: { name: 'linear', status: 'connected' } };

describe('McpRuntimeStore', () => {
  let openWindow: jest.SpyInstance;

  beforeEach(() => {
    jest.useFakeTimers();
    openWindow = jest.spyOn(window, 'open').mockReturnValue(null);
  });

  afterEach(() => {
    openWindow.mockRestore();
    jest.useRealTimers();
  });

  it('starts a sign-in and asks for the state until the server is connected', () => {
    const { runtime, facade } = open();

    runtime.startMcpInteractiveAuth('linear');

    expect(facade.startMcpAuth).toHaveBeenCalledWith('client-1', 'agent-1', 'linear');
    expect(openWindow).toHaveBeenCalledWith('https://login.example', '_blank', 'noopener,noreferrer');
    expect(runtime.mcpAuthPasteKey()).toBe('linear');

    facade.listMcpStatuses.mockReturnValue(of(connected));
    jest.advanceTimersByTime(3000);
    expect(runtime.mcpAuthConnected('linear')).toBe(true);
    expect(runtime.mcpAuthButtonDisabled('linear')).toBe(true);

    const asked = facade.listMcpStatuses.mock.calls.length;

    jest.advanceTimersByTime(9000);
    expect(facade.listMcpStatuses).toHaveBeenCalledTimes(asked);
  });

  it('shows why a sign-in did not start', () => {
    const { runtime, facade } = open();

    facade.startMcpAuth.mockReturnValueOnce(throwError(() => ({ error: { message: 'Busy' }, message: '409' })));
    runtime.startMcpInteractiveAuth('linear');

    expect(runtime.mcpAuthError()).toBe('Busy');
    expect(runtime.mcpAuthButtonDisabled('linear')).toBe(false);
  });

  it('completes a sign-in with the address of its last page', () => {
    const { runtime, facade } = open();

    runtime.mcpAuthPasteKey.set('linear');
    runtime.mcpAuthPasteValue.set('http://localhost/callback?code=c&state=s');
    facade.listMcpStatuses.mockReturnValue(of(connected));
    runtime.completeMcpAuthWithPastedResponse('linear');

    expect(facade.completeMcpAuth).toHaveBeenCalledWith('client-1', 'agent-1', 'linear', { code: 'c', state: 's' });
    expect([runtime.mcpAuthPasteKey(), runtime.mcpAuthPasteValue(), runtime.mcpAuthPasteBusy()]).toEqual([
      null,
      '',
      false,
    ]);
    expect(runtime.mcpAuthConnected('linear')).toBe(true);
  });

  it.each([
    ['', 'Paste the address'],
    ['http://localhost/', 'contains no authorization response'],
    ['http://localhost/?error=access_denied&state=s', 'The sign-in was not completed'],
  ])('explains what is wrong with the address "%s"', (address, message) => {
    const { runtime, facade } = open();

    runtime.mcpAuthPasteValue.set(address);
    runtime.completeMcpAuthWithPastedResponse('linear');

    expect(runtime.mcpAuthError()).toContain(message);
    expect(facade.completeMcpAuth).not.toHaveBeenCalled();
  });

  it('shows why a sign-in was not completed', () => {
    const { runtime, facade } = open();

    runtime.mcpAuthPasteValue.set('http://localhost/callback?code=c&state=s');
    facade.completeMcpAuth.mockReturnValueOnce(throwError(() => ({ message: 'Wrong state' })));
    runtime.completeMcpAuthWithPastedResponse('linear');

    expect([runtime.mcpAuthError(), runtime.mcpAuthPasteBusy()]).toEqual(['Wrong state', false]);
  });

  it('waits with the sign-in until the configuration is applied', () => {
    const { runtime, facade } = open({ sync: { syncStatus: 'pending' } });

    expect(runtime.mcpConfigApplying()).toBe(true);
    runtime.startMcpInteractiveAuth('linear');
    expect(facade.startMcpAuth).not.toHaveBeenCalled();

    facade.load.mockReturnValue(
      of({ config: {}, secretKeys: [], sync: { syncStatus: 'synced', unavailableModels: ['a/b'] } }),
    );
    jest.advanceTimersByTime(3000);
    expect(runtime.mcpConfigApplying()).toBe(false);
    expect(runtime.syncUnavailableModels()).toEqual(['a/b']);

    const loaded = facade.load.mock.calls.length;

    jest.advanceTimersByTime(9000);
    expect(facade.load).toHaveBeenCalledTimes(loaded);
  });

  it('has nothing to ask outside of an environment', () => {
    const { runtime, facade } = open({ layer: 'workspace' });

    runtime.refreshStatuses();
    runtime.startMcpInteractiveAuth('linear');
    runtime.pollConfigSyncWhilePending();

    expect(facade.listMcpStatuses).not.toHaveBeenCalled();
    expect(facade.startMcpAuth).not.toHaveBeenCalled();
  });
});
