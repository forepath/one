import { isContributorUi, registerContributorUi } from './contributor-ui.utils';

describe('registerContributorUi', () => {
  it('marks the root file', () => {
    const ui = registerContributorUi('contributor', 1, { key: 'antivirus', displayName: () => 'Antivirus' });

    expect(ui).toMatchObject({ registration: 1, kind: 'contributor', apiVersion: 1, key: 'antivirus' });
    expect(isContributorUi(ui)).toBe(true);
  });

  it('refuses keys that cannot be part of an address', () => {
    expect(() => registerContributorUi('area', 1, { key: 'Anti Virus', displayName: () => '' })).toThrow();
  });

  it.each([null, undefined, {}, 'antivirus', { registration: 1, key: 'x', kind: 'contributor' }])(
    'does not accept %j',
    (value) => {
      expect(isContributorUi(value)).toBe(false);
    },
  );
});
