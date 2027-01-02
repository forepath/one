import { isConfirmationUsable, isSameSigningTarget } from './signing-targets.utils';

describe('signing targets', () => {
  it('compares documents and links', () => {
    const link = { kind: 'public' as const, token: 'a' };
    const own = { kind: 'customer' as const, documentId: 'a' };

    expect(isSameSigningTarget(link, { ...link })).toBe(true);
    expect(isSameSigningTarget(own, { ...own })).toBe(true);
    expect(isSameSigningTarget(own, { ...own, documentId: 'b' })).toBe(false);
    expect(isSameSigningTarget(own, link)).toBe(false);
    expect(isSameSigningTarget(own, null)).toBe(false);
  });

  it('confirmations expire a minute early', () => {
    const now = Date.parse('2026-12-19T10:00:00Z');

    expect(isConfirmationUsable(null, now)).toBe(false);
    expect(
      isConfirmationUsable({ confirmationToken: 't', expiresAt: '2026-12-19T10:00:30Z', method: 'step_up' }, now),
    ).toBe(false);
    expect(
      isConfirmationUsable({ confirmationToken: 't', expiresAt: '2026-12-19T10:30:00Z', method: 'step_up' }, now),
    ).toBe(true);
  });
});
