import {
  antivirusSignaturesOutdated,
  antivirusStateNotices,
  antivirusStateResolutions,
  type AntivirusNoticeState,
} from './antivirus-notices.utils';

describe('antivirusStateNotices', () => {
  const now = new Date('2026-12-21T12:00:00Z');
  const fresh = new Date('2026-12-21T06:00:00Z');
  const old = new Date('2026-12-17T06:00:00Z');
  const state = (overrides: Partial<AntivirusNoticeState> = {}): AntivirusNoticeState => ({
    installed: true,
    daemonActive: true,
    signaturesUpdatedAt: fresh,
    collectedAt: now,
    ...overrides,
  });
  const codes = (notices: Array<{ code: string }>) => notices.map((notice) => notice.code);

  it('notifies when the resident scanner stops in daemon mode', () => {
    const notices = antivirusStateNotices(state(), state({ daemonActive: false }), { daemonExpected: true });

    expect(notices).toEqual([expect.objectContaining({ code: 'antivirus.daemon_inactive', severity: 'danger' })]);
  });

  it('ignores an inactive scanner in on-demand mode, without a running baseline or when it stays down', () => {
    expect(antivirusStateNotices(state(), state({ daemonActive: false }), { daemonExpected: false })).toEqual([]);
    expect(antivirusStateNotices(null, state({ daemonActive: false }), { daemonExpected: true })).toEqual([]);
    expect(
      antivirusStateNotices(state({ daemonActive: false }), state({ daemonActive: false }), { daemonExpected: true }),
    ).toEqual([]);
  });

  it('notifies once when the signatures become outdated', () => {
    expect(
      codes(antivirusStateNotices(state(), state({ signaturesUpdatedAt: old }), { daemonExpected: false })),
    ).toEqual(['antivirus.signatures_outdated']);
    expect(codes(antivirusStateNotices(null, state({ signaturesUpdatedAt: old }), { daemonExpected: false }))).toEqual([
      'antivirus.signatures_outdated',
    ]);
    expect(
      antivirusStateNotices(state({ signaturesUpdatedAt: old }), state({ signaturesUpdatedAt: old }), {
        daemonExpected: false,
      }),
    ).toEqual([]);
  });

  it('treats unknown or uninstalled signatures as not outdated', () => {
    expect(antivirusSignaturesOutdated(state({ signaturesUpdatedAt: null }))).toBe(false);
    expect(antivirusSignaturesOutdated(state({ installed: false, signaturesUpdatedAt: old }))).toBe(false);
    expect(antivirusSignaturesOutdated(state({ signaturesUpdatedAt: old }))).toBe(true);
  });
});

describe('antivirusStateResolutions', () => {
  const now = new Date('2026-12-21T12:00:00Z');
  const fresh = new Date('2026-12-21T06:00:00Z');
  const old = new Date('2026-12-17T06:00:00Z');
  const state = (overrides: Partial<AntivirusNoticeState> = {}): AntivirusNoticeState => ({
    installed: true,
    daemonActive: true,
    signaturesUpdatedAt: fresh,
    collectedAt: now,
    daemonExpected: true,
    ...overrides,
  });
  const daemon = { daemonExpected: true };

  it('resolves the scanner notice with a recovery notice when the scanner runs again', () => {
    expect(antivirusStateResolutions(state({ daemonActive: false }), state(), daemon)).toEqual([
      expect.objectContaining({
        code: 'antivirus.daemon_inactive',
        recovery: { defaultMessage: expect.objectContaining({ en: expect.stringContaining('running again') }) },
      }),
    ]);
  });

  it('resolves silently when the scanner is no longer expected or Antivirus was removed', () => {
    const [onDemand] = antivirusStateResolutions(state({ daemonActive: false }), state({ daemonActive: false }), {
      daemonExpected: false,
    });
    const [removed] = antivirusStateResolutions(
      state({ daemonActive: false }),
      state({ installed: false, daemonActive: false }),
      daemon,
    );

    expect(onDemand).toEqual({ code: 'antivirus.daemon_inactive' });
    expect(removed).toEqual({ code: 'antivirus.daemon_inactive' });
  });

  it('resolves the signatures notice when they are fresh again', () => {
    expect(antivirusStateResolutions(state({ signaturesUpdatedAt: old }), state(), daemon)).toEqual([
      expect.objectContaining({ code: 'antivirus.signatures_outdated', recovery: expect.any(Object) }),
    ]);
  });

  it('stays silent without a baseline, while problems last and when they start', () => {
    expect(antivirusStateResolutions(null, state(), daemon)).toEqual([]);
    expect(antivirusStateResolutions(state(), state(), daemon)).toEqual([]);
    expect(
      antivirusStateResolutions(
        state({ daemonActive: false, signaturesUpdatedAt: old }),
        state({ daemonActive: false, signaturesUpdatedAt: old }),
        daemon,
      ),
    ).toEqual([]);
    expect(
      antivirusStateResolutions(state(), state({ daemonActive: false, signaturesUpdatedAt: old }), daemon),
    ).toEqual([]);
  });
});
