import { parseConfigBoolean, readDefaultAutomaticMode, toAutomaticMode } from './update-manager-config.utils';

describe('update-manager-config.utils', () => {
  it('reads flags of the catalog', () => {
    expect(parseConfigBoolean('True')).toBe(true);
    expect(parseConfigBoolean('1')).toBe(true);
    expect(parseConfigBoolean('no')).toBe(false);
    expect(parseConfigBoolean(undefined)).toBe(false);
  });

  it('only accepts known modes', () => {
    expect(readDefaultAutomaticMode({ UPDATES_DEFAULT_AUTOMATIC: ' ALL ' })).toBe('all');
    expect(readDefaultAutomaticMode({ UPDATES_DEFAULT_AUTOMATIC: 'weekly' })).toBe('security');
    expect(toAutomaticMode('all')).toBe('all');
    expect(toAutomaticMode('off')).toBe('off');
    expect(toAutomaticMode("all'; reboot")).toBeUndefined();
    expect(toAutomaticMode(undefined)).toBeUndefined();
  });
});
