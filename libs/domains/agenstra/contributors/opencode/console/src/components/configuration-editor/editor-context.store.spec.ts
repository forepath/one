import { TestBed } from '@angular/core/testing';

import { createEditor } from '../../testing/editor.testing';

import { EditorContextStore } from './editor-context.store';

describe('EditorContextStore', () => {
  it('knows whose configuration is shown', () => {
    createEditor({ layer: 'agent' });
    const context = TestBed.inject(EditorContextStore);

    expect(context.target()).toEqual({ layer: 'agent', clientId: 'client-1', agentId: 'agent-1' });
    expect(context.showMcpRuntimeAuth()).toBe(true);
  });

  it('says on a page that the configuration is saved', () => {
    const { notify, host } = createEditor({ presentation: 'page' });
    const configuration = { config: {}, secretKeys: [] };

    TestBed.inject(EditorContextStore).saved(configuration);

    expect(notify.success).toHaveBeenCalledWith('Configuration saved.');
    expect(host.saved).toHaveBeenCalledWith(configuration);
  });

  it('leaves the message about saving to the surroundings of a dialog', () => {
    const { notify, host } = createEditor({ presentation: 'modal' });

    TestBed.inject(EditorContextStore).saved({ config: {}, secretKeys: [] });

    expect(notify.success).not.toHaveBeenCalled();
    expect(host.saved).toHaveBeenCalled();
  });

  it('keeps a failure next to the form in a dialog', () => {
    const { notify } = createEditor({ presentation: 'modal' });

    expect(TestBed.inject(EditorContextStore).reportFailure('No')).toBe('No');
    expect(notify.error).not.toHaveBeenCalled();
  });

  it('shows a failure as a notice on a page', () => {
    const { notify } = createEditor({ presentation: 'page' });

    expect(TestBed.inject(EditorContextStore).reportFailure('No')).toBeNull();
    expect(notify.error).toHaveBeenCalledWith('No');
  });

  it('opens files and addresses', () => {
    const { host } = createEditor();
    const open = jest.spyOn(window, 'open').mockReturnValue(null);
    const context = TestBed.inject(EditorContextStore);

    context.editPathFile('./a.md');
    context.openExternalUrl('https://a.example');

    expect(host.editPathFile).toHaveBeenCalledWith('./a.md');
    expect(host.openExternalUrl).toHaveBeenCalledWith('https://a.example');
    expect(open).toHaveBeenCalledWith('https://a.example', '_blank', 'noopener,noreferrer');
    open.mockRestore();
  });
});
