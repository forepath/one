import { TestBed } from '@angular/core/testing';

import { createEditor } from '../../testing/editor.testing';

import { PluginsStore } from './plugins.store';

const open = (options: Parameters<typeof createEditor>[0] = {}) => ({
  ...createEditor(options),
  plugins: TestBed.inject(PluginsStore),
});

describe('PluginsStore', () => {
  it('changes names and options', () => {
    const { plugins, config } = open({ config: { plugins: ['one', { package: 'two', options: { a: 1 } }] } });

    plugins.addPlugin();
    plugins.updatePluginPackage(2, 'three');
    plugins.updatePluginPackage(1, 'zwei');
    plugins.updatePluginOptions(0, '{"b":2}');
    plugins.updatePluginOptions(1, ' ');

    expect(config()).toEqual({ plugins: [{ package: 'one', options: { b: 2 } }, 'zwei', 'three'] });
    expect([plugins.isPluginPackageDirty(0), plugins.isPluginOptionsDirty(0)]).toEqual([false, true]);
    expect([plugins.isPluginPackageDirty(1), plugins.isPluginOptionsDirty(1)]).toEqual([true, true]);
  });

  it('keeps the options as long as the JSON has a mistake', () => {
    const { plugins, config, draft } = open({ config: { plugins: ['one'] } });

    plugins.updatePluginOptions(0, '{');
    expect(draft.error()).toBe('Invalid plugin options JSON');
    expect(config()).toEqual({ plugins: ['one'] });

    plugins.updatePluginOptions(0, '{}');
    expect(draft.error()).toBeNull();
  });

  it('lists inherited and removed plugins', () => {
    const { plugins, config } = open({
      layer: 'workspace',
      config: { plugins: ['one'] },
      inheritedAdditive: [{ path: '/plugins', items: ['above'] }],
    });

    plugins.removePlugin(0);

    expect(config()).toEqual({});
    expect(
      plugins.pluginEntries().map(({ packageName, inherited, deleted }) => [packageName, inherited, deleted]),
    ).toEqual([
      ['above', true, false],
      ['one', false, true],
    ]);
  });

  it('changes nothing that is locked', () => {
    const { plugins, config } = open({ lockedPaths: ['/plugins'] });

    plugins.addPlugin();
    plugins.updatePluginPackage(0, 'x');
    plugins.updatePluginOptions(0, '{}');
    plugins.removePlugin(0);

    expect(config()).toEqual({});
  });
});
