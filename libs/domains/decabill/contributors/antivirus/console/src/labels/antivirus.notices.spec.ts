import { antivirusNotices } from './antivirus.notices';

describe('antivirusNotices', () => {
  const context = { isStaff: () => false, serviceLink: jest.fn((_, tab) => ({ commands: ['/service', tab] })) };
  const notices = antivirusNotices(context);

  it('cover every event and code of the backend', () => {
    expect(Object.keys(notices.events ?? {})).toEqual([
      'antivirus_threat.detected',
      'antivirus_scan.completed',
      'antivirus_scan.failed',
    ]);
    expect(Object.keys(notices.codes ?? {})).toEqual([
      'antivirus.daemon_inactive',
      'antivirus.signatures_outdated',
      'antivirus.daemon_inactive.resolved',
      'antivirus.signatures_outdated.resolved',
      'antivirus.threats.resolved',
    ]);
  });

  it('open the tab of the service', () => {
    const presenter = notices.events?.['antivirus_threat.detected'];
    const event = { params: { infectedFiles: 3 } } as never;

    expect(presenter?.link?.(event)).toEqual({ commands: ['/service', 'antivirus'] });
    expect(typeof presenter?.message === 'function' && presenter.message(event, {} as never)).toBe(
      'The antivirus scan found 3 infected files.',
    );
  });
});
