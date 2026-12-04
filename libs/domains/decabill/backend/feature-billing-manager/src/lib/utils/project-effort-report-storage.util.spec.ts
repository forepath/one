import { buildProjectEffortReportStorageKey } from './project-effort-report-storage.util';

describe('buildProjectEffortReportStorageKey', () => {
  it('uses subscription folder when present', () => {
    expect(
      buildProjectEffortReportStorageKey({
        id: 'inv-1',
        subscriptionId: 'sub-1',
        userId: 'user-1',
      }),
    ).toBe('sub-1/inv-1-effort-report.pdf');
  });

  it('uses manual user folder when subscription is missing', () => {
    expect(
      buildProjectEffortReportStorageKey({
        id: 'inv-2',
        subscriptionId: null,
        userId: 'user-2',
      }),
    ).toBe('manual/user-2/inv-2-effort-report.pdf');
  });

  it('treats blank subscription id as manual', () => {
    expect(
      buildProjectEffortReportStorageKey({
        id: 'inv-3',
        subscriptionId: '   ',
        userId: 'user-3',
      }),
    ).toBe('manual/user-3/inv-3-effort-report.pdf');
  });
});
