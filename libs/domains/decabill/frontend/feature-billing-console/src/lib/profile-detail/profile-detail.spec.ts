import { parseProfileTab } from './profile-detail-host';
import { appUrl, formatMinutes, monthsAgoIso, profileDisplayName } from './profile-detail.util';
import { profileTrustBadgeColor, profileTrustFactorCount, profileTrustFactorLabel } from './profile-trust-labels';

jest.mock('../billing-country-options', () => ({
  BILLING_COUNTRY_OPTIONS: [],
  DEFAULT_BILLING_COUNTRY_CODE: 'DE',
  getCountryDisplayName: (code: string) => code,
  withOptionalCountry: jest.requireActual('../billing-country-default').withOptionalCountry,
}));

describe('profile detail helpers', () => {
  it('falls back to the first tab for unknown tab segments', () => {
    const tabs = ['overview', 'invoices'] as const;

    expect(parseProfileTab('invoices', tabs)).toBe('invoices');
    expect(parseProfileTab('nope', tabs)).toBe('overview');
    expect(parseProfileTab(null, tabs)).toBe('overview');
  });

  it('names a profile by company, person or fallback', () => {
    expect(profileDisplayName({ company: 'ACME', firstName: 'A', lastName: 'B' })).toBe('ACME');
    expect(profileDisplayName({ firstName: 'Ada', lastName: 'Lovelace' })).toBe('Ada Lovelace');
    expect(profileDisplayName({ company: '  ' }, 'C-1')).toBe('C-1');
    expect(profileDisplayName(null, 'x')).toBe('x');
  });

  it('formats durations and month starts', () => {
    expect(formatMinutes(45)).toBe('45 min');
    expect(formatMinutes(120)).toBe('2 h');
    expect(formatMinutes(95)).toBe('1 h 35 min');
    expect(monthsAgoIso(11, new Date(Date.UTC(2026, 11, 20)))).toBe('2026-01-01');
  });

  it('builds app URLs and skips empty query values', () => {
    expect(appUrl('/administration/billing', { 'inv-q': 'INV-1', f: null })).toBe(
      '/administration/billing?inv-q=INV-1',
    );
    expect(appUrl('/administration/projects/p1')).toBe('/administration/projects/p1');
  });

  it('localizes known factor ids and keeps the backend label for unknown ones', () => {
    expect(profileTrustFactorLabel({ id: 'account_locked', label: 'x' })).toBe('Account locked');
    expect(profileTrustFactorLabel({ id: 'external_factor', label: 'From a plugin' })).toBe('From a plugin');
    expect(profileTrustFactorCount({ metadata: { count: 3 } })).toBe(3);
    expect(profileTrustFactorCount({ metadata: { months: 4 } })).toBe(4);
    expect(profileTrustFactorCount({})).toBeNull();
    expect(profileTrustBadgeColor('red')).toBe('danger');
    expect(profileTrustBadgeColor(null)).toBe('secondary');
  });
});
