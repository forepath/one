import { profileTrustBadgeColor, profileTrustFactorCount, profileTrustFactorLabel } from './profile-trust.labels';

describe('texts of the trust score', () => {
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
