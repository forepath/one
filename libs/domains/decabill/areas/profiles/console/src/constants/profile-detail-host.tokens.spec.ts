import { parseProfileTab } from './profile-detail-host.tokens';

describe('parseProfileTab', () => {
  it('falls back to the first tab for unknown tab segments', () => {
    const tabs = ['overview', 'invoices'] as const;

    expect(parseProfileTab('invoices', tabs)).toBe('invoices');
    expect(parseProfileTab('nope', tabs)).toBe('overview');
    expect(parseProfileTab(null, tabs)).toBe('overview');
  });
});
