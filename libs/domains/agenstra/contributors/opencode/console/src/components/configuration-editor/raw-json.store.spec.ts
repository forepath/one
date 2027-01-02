import { TestBed } from '@angular/core/testing';

import { createEditor } from '../../testing/editor.testing';

import { RawJsonStore } from './raw-json.store';

const open = (options: Parameters<typeof createEditor>[0] = {}) => ({
  ...createEditor(options),
  rawJson: TestBed.inject(RawJsonStore),
});

describe('RawJsonStore', () => {
  it('shows the configuration with its overrides', () => {
    const { rawJson } = open({ config: { shell: 'bash' }, overrides: { shell: 'zsh' } });

    expect(JSON.parse(rawJson.rawJson())).toEqual({ shell: 'zsh' });
    expect(JSON.parse(rawJson.overridesJson())).toEqual({ shell: 'zsh' });
    expect([rawJson.rawError(), rawJson.overridesError()]).toEqual([null, null]);
  });

  it('takes valid overrides into the draft while somebody types', () => {
    const { rawJson, draft } = open();

    rawJson.changeOverrides('{"shell":"zsh"}');
    expect(draft.overrides()).toEqual({ shell: 'zsh' });

    rawJson.changeOverrides('{"shell"');
    expect(rawJson.overridesError()).toBe('Invalid JSON');
    expect(draft.overrides()).toEqual({ shell: 'zsh' });
    expect(rawJson.commitOverrides()).toBe(false);
    expect(draft.error()).toBe('Invalid JSON');
  });

  it('puts the JSON into the configuration', () => {
    const { rawJson, draft, config } = open({ overrides: { username: 'me' } });

    rawJson.changeRaw('{"shell":"zsh"}');

    expect(rawJson.commitRawToConfig()).toBe(true);
    expect(config()).toEqual({ shell: 'zsh' });
    expect([draft.overrides(), rawJson.overridesJson()]).toEqual([{}, '{}']);
  });

  it('refuses what a level above locks', () => {
    const { rawJson, draft, config } = open({ layer: 'workspace', lockedPaths: ['/shell'] });

    rawJson.changeRaw('{"shell":"zsh"}');
    rawJson.changeOverrides('{"shell":"zsh"}');

    expect(rawJson.rawError()).toBeTruthy();
    expect([rawJson.commitRawToConfig(), rawJson.commitOverrides()]).toEqual([false, false]);
    expect(draft.error()).toBe(rawJson.overridesError());
    expect(config()).toEqual({});
  });

  it('refuses invalid JSON', () => {
    const { rawJson, draft } = open();

    rawJson.changeRaw('nope');

    expect(rawJson.commitRawToConfig()).toBe(false);
    expect([rawJson.rawError(), draft.error()]).toEqual(['Invalid JSON', 'Invalid JSON']);
  });
});
