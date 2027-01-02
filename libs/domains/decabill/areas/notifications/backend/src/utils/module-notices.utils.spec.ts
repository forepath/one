import { toModuleNoticeParams, validateModuleNotice } from './module-notices.utils';

describe('notices of modules', () => {
  it('validates the namespaced code and the severity', () => {
    expect(
      validateModuleNotice('update-manager', { code: 'update_manager.reboot_required', severity: 'warning' }),
    ).toBeTruthy();
    expect(
      validateModuleNotice('antivirus', { code: 'update_manager.reboot_required', severity: 'warning' }),
    ).toBeNull();
    expect(validateModuleNotice('antivirus', { code: 'antivirus', severity: 'warning' })).toBeNull();
    expect(validateModuleNotice('antivirus', { code: 'antivirus.Bad-Code', severity: 'warning' })).toBeNull();
    expect(validateModuleNotice('antivirus', { code: 'antivirus.x', severity: 'fatal' as never })).toBeNull();
  });

  it('keeps the names that Decabill sets itself', () => {
    expect(toModuleNoticeParams({ count: 3, moduleKey: 'spoofed', itemId: 'i' })).toEqual({ count: 3 });
  });
});
