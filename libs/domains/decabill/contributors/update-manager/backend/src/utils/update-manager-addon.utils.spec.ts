import { hasActiveUpdateManager } from './update-manager-addon.utils';

describe('hasActiveUpdateManager', () => {
  const row = { status: 'active', addon: { implementationType: 'module', moduleKey: 'update-manager' } };

  it('only counts the active add-on of this module', () => {
    expect(hasActiveUpdateManager([row] as never)).toBe(true);
    expect(hasActiveUpdateManager([])).toBe(false);
    expect(hasActiveUpdateManager([{ ...row, status: 'removed' }] as never)).toBe(false);
    expect(hasActiveUpdateManager([{ ...row, addon: { ...row.addon, moduleKey: 'antivirus' } }] as never)).toBe(false);
    expect(hasActiveUpdateManager([{ ...row, addon: { ...row.addon, implementationType: 'script' } }] as never)).toBe(
      false,
    );
  });
});
