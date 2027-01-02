import { pluginOptionsObject, pluginPackageName, toPluginEntryView } from './plugin-entries.utils';

describe('plugin entries', () => {
  it('reads name and options', () => {
    const entry = { package: 'a', options: { b: 1 } };

    expect([pluginPackageName('a'), pluginPackageName(entry), pluginPackageName({})]).toEqual(['a', 'a', undefined]);
    expect([pluginOptionsObject(entry), pluginOptionsObject('a')]).toEqual([{ b: 1 }, undefined]);
  });

  it('shows options as JSON, and everything else as it is', () => {
    const textOf = (item: unknown) => {
      const { packageName, optionsJson } = toPluginEntryView(item, 0, false, false, false);

      return [packageName, optionsJson.replace(/\s/g, '')];
    };

    expect(textOf('a')).toEqual(['a', '']);
    expect(textOf({ package: 'a' })).toEqual(['a', '']);
    expect(textOf({ package: 'a', options: { b: 1 } })).toEqual(['a', '{"b":1}']);
    expect(textOf({ odd: true })).toEqual(['', '{"odd":true}']);
    expect(toPluginEntryView('a', -1, true, false, true)).toMatchObject({ index: -1, inherited: true, deleted: true });
  });
});
