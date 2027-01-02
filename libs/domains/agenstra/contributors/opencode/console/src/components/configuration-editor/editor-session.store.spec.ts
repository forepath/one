import { TestBed } from '@angular/core/testing';
import { throwError } from 'rxjs';

import { createEditor } from '../../testing/editor.testing';
import { McpRuntimeStore } from '../mcp-runtime/mcp-runtime.store';

import { EditorSessionStore } from './editor-session.store';
import { RawJsonStore } from './raw-json.store';
import { SecretsStore } from './secrets.store';
import { ValuesStore } from './values.store';

const open = (options: Parameters<typeof createEditor>[0]) => {
  const editor = createEditor(options);

  return { ...editor, session: TestBed.inject(EditorSessionStore), values: TestBed.inject(ValuesStore) };
};

describe('EditorSessionStore', () => {
  it('loads a configuration without changes', () => {
    const { session, draft, facade } = open({ config: { shell: 'bash' }, sync: { syncStatus: 'synced' } });

    expect(facade.load).toHaveBeenCalledWith({ layer: 'global', clientId: null, agentId: null });
    expect(draft.loading()).toBe(false);
    expect([session.isDirty(), session.canSave()]).toEqual([false, false]);
    expect(TestBed.inject(McpRuntimeStore).configSyncStatus()).toBe('synced');
  });

  it('shows why loading failed', () => {
    const { session, draft, facade } = open({ unloaded: true });

    facade.load.mockReturnValueOnce(throwError(() => ({ message: 'Gone' })));
    session.load();

    expect([draft.error(), draft.loading(), session.isDirty()]).toEqual(['Gone', false, false]);
  });

  it('saves the changes with locks and is unchanged afterwards', () => {
    const { session, values, facade, host } = open({ config: { shell: 'bash' }, locks: ['/username'] });

    values.setString('shell', 'zsh');
    expect(session.canSave()).toBe(true);
    session.save();

    expect(facade.save).toHaveBeenCalledWith(
      { layer: 'global', clientId: null, agentId: null },
      { config: { shell: 'zsh' }, overrides: {}, locks: ['/username'] },
    );
    expect(host.saved).toHaveBeenCalled();
    expect(session.isDirty()).toBe(false);
  });

  it('sends no locks for an environment, but new and removed secrets', () => {
    const { session, facade } = open({ layer: 'agent', secretKeys: ['HTTP_PROXY'] });
    const secrets = TestBed.inject(SecretsStore);

    secrets.setSecretDraft('NO_PROXY', 'localhost');
    secrets.setSecretDraft('HTTP_PROXY', '');
    session.save();

    const payload = facade.save.mock.calls[0][1] as Record<string, unknown>;

    expect(payload).not.toHaveProperty('locks');
    expect(payload['secrets']).toEqual({ NO_PROXY: 'localhost', HTTP_PROXY: '' });
  });

  it('keeps the changes when saving fails', () => {
    const { session, values, facade, notify, draft } = open({});

    facade.save.mockReturnValueOnce(throwError(() => ({ message: 'Not possible' })));
    values.setString('shell', 'zsh');
    session.save();

    expect(notify.error).toHaveBeenCalledWith('Not possible');
    expect([draft.saving(), session.isDirty()]).toEqual([false, true]);
  });

  it('changes to JSON and back, and puts the overrides into the configuration', () => {
    const { session, config, draft } = open({ config: { shell: 'bash' }, overrides: { username: 'me' } });
    const rawJson = TestBed.inject(RawJsonStore);

    session.toggleMode();
    expect(session.mode()).toBe('raw');
    expect(session.modeToggleTitle()).toBe('Switch to structured editor');
    expect(JSON.parse(rawJson.rawJson())).toEqual({ shell: 'bash', username: 'me' });

    session.toggleMode();
    expect(session.mode()).toBe('structured');
    expect(config()).toEqual({ shell: 'bash', username: 'me' });
    expect(draft.overrides()).toEqual({});
  });

  it('stays with the JSON and saves nothing as long as it has a mistake', () => {
    const { session, facade } = open({ config: { shell: 'bash' } });

    session.toggleMode();
    TestBed.inject(RawJsonStore).changeRaw('{');
    session.toggleMode();
    session.save();

    expect(session.mode()).toBe('raw');
    expect([session.isDirty(), session.canSave()]).toEqual([true, false]);
    expect(facade.save).not.toHaveBeenCalled();
  });

  it('does not save what a level above locks', () => {
    const { session, draft, facade } = open({ layer: 'workspace', lockedPaths: ['/shell'] });

    draft.config.set({ shell: 'zsh' });
    session.save();

    expect(draft.error()).toBeTruthy();
    expect(facade.save).not.toHaveBeenCalled();
  });
});
