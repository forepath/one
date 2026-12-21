import { updateManagerStateNotices, updateManagerStateResolutions } from './update-manager-notices.utils';

describe('updateManagerStateNotices', () => {
  const codes = (notices: Array<{ code: string }>) => notices.map((notice) => notice.code);

  it('notifies when security updates become pending (with the count)', () => {
    const notices = updateManagerStateNotices(
      { securityCount: 0, rebootRequired: false },
      { securityCount: 4, rebootRequired: false },
    );

    expect(notices).toEqual([
      expect.objectContaining({
        code: 'update_manager.security_updates_pending',
        severity: 'warning',
        params: { count: 4 },
      }),
    ]);
    expect(codes(updateManagerStateNotices(null, { securityCount: 1, rebootRequired: false }))).toEqual([
      'update_manager.security_updates_pending',
    ]);
  });

  it('notifies when a reboot becomes required', () => {
    expect(
      codes(
        updateManagerStateNotices(
          { securityCount: 2, rebootRequired: false },
          { securityCount: 2, rebootRequired: true },
        ),
      ),
    ).toEqual(['update_manager.reboot_required']);
  });

  it('stays silent while the state does not change or improves', () => {
    expect(
      updateManagerStateNotices({ securityCount: 2, rebootRequired: true }, { securityCount: 5, rebootRequired: true }),
    ).toEqual([]);
    expect(
      updateManagerStateNotices(
        { securityCount: 2, rebootRequired: true },
        { securityCount: 0, rebootRequired: false },
      ),
    ).toEqual([]);
    expect(updateManagerStateNotices(null, { securityCount: 0, rebootRequired: false })).toEqual([]);
  });
});

describe('updateManagerStateResolutions', () => {
  const codes = (resolutions: Array<{ code: string }>) => resolutions.map((resolution) => resolution.code);

  it('resolves both notices with recovery notices when the state is back to normal', () => {
    const resolutions = updateManagerStateResolutions(
      { securityCount: 3, rebootRequired: true },
      { securityCount: 0, rebootRequired: false },
    );

    expect(codes(resolutions)).toEqual(['update_manager.security_updates_pending', 'update_manager.reboot_required']);
    expect(resolutions.every((resolution) => !!resolution.recovery?.defaultMessage.en)).toBe(true);
    expect(resolutions.every((resolution) => !!resolution.recovery?.defaultMessage.de)).toBe(true);
  });

  it('stays silent without a baseline, while problems last and when they start', () => {
    expect(updateManagerStateResolutions(null, { securityCount: 0, rebootRequired: false })).toEqual([]);
    expect(
      updateManagerStateResolutions(
        { securityCount: 3, rebootRequired: true },
        { securityCount: 1, rebootRequired: true },
      ),
    ).toEqual([]);
    expect(
      updateManagerStateResolutions(
        { securityCount: 0, rebootRequired: false },
        { securityCount: 2, rebootRequired: true },
      ),
    ).toEqual([]);
  });
});
