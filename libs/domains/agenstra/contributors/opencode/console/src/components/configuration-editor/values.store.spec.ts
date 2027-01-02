import { TestBed } from '@angular/core/testing';

import { createEditor } from '../../testing/editor.testing';

import { ValuesStore } from './values.store';

const open = (options: Parameters<typeof createEditor>[0] = {}) => ({
  ...createEditor(options),
  values: TestBed.inject(ValuesStore),
});

describe('ValuesStore', () => {
  it('sets values by their type and removes empty ones', () => {
    const { values, config } = open({ config: { username: 'me' } });

    values.setString('shell', 'zsh');
    values.setString('username', ' ');
    values.setBoolean('snapshots', false);
    values.setNumber('subagent_depth', ' 2 ');
    values.setStringList('watcher.ignore', ' a \n\nb');

    expect(config()).toEqual({ shell: 'zsh', snapshots: false, subagent_depth: 2, watcher: { ignore: ['a', 'b'] } });

    values.setNumber('subagent_depth', '');
    values.setStringList('watcher.ignore', '');
    expect(config()).toEqual({ shell: 'zsh', snapshots: false });
  });

  it('changes nothing that is locked', () => {
    const { values, config } = open({ lockedPaths: ['/shell', '/compaction', '/mcp_allow', '/model_allow'] });

    values.setString('shell', 'zsh');
    values.setBoolean('compaction.auto', true);
    values.setNumber('compaction.buffer', '3');
    values.setStringList('mcp_allow', 'x');
    values.appendKnownMcpToList('mcp_allow', 'x');
    values.appendKnownModelToList('model_allow', 'openai', 'gpt');

    expect(config()).toEqual({});
  });

  it('adds to lists without repeating', () => {
    const { values, config } = open({ config: { enabled_providers: ['openai'] } });

    values.appendKnownProviderToList('enabled_providers', ' openai ');
    values.appendKnownProviderToList('enabled_providers', 'anthropic');
    values.appendKnownProviderToList('enabled_providers', ' ');

    for (let round = 0; round < 2; round++) {
      values.appendKnownModelToList('model_allow', 'openai', 'gpt');
      values.appendKnownMcpToList('mcp_deny', 'io.example/files');
    }

    values.appendKnownModelToList('model_allow', 'openai', '');

    expect(config()).toEqual({
      enabled_providers: ['openai', 'anthropic'],
      model_allow: ['openai/gpt'],
      mcp_deny: ['io.example/files'],
    });
  });

  it('clears a default model that is no longer allowed', () => {
    const { values, config } = open({ config: { model: 'openai/gpt' } });

    values.setStringList('disabled_providers', 'openai');

    expect(config()).toEqual({ disabled_providers: ['openai'] });
  });
});
