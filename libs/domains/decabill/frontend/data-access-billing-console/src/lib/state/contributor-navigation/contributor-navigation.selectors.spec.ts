import { initialContributorNavigationState } from './contributor-navigation.reducer';
import {
  selectContributorNavigationAdmin,
  selectContributorNavigationCustomer,
  selectContributorNavigationHasEntry,
  selectContributorNavigationLoaded,
} from './contributor-navigation.selectors';

describe('contributor navigation selectors', () => {
  const entry = {
    id: 'networks',
    label: 'Networks',
    icon: 'diagram-3',
    order: 10,
    moduleKey: 'interconnect',
    moduleName: 'interconnect',
  };
  const root = {
    contributorNavigation: { ...initialContributorNavigationState, customer: [entry], loaded: true },
  };

  it('selects the areas and the loaded flag', () => {
    expect(selectContributorNavigationCustomer(root)).toEqual([entry]);
    expect(selectContributorNavigationAdmin(root)).toEqual([]);
    expect(selectContributorNavigationLoaded(root)).toBe(true);
  });

  it('checks entries per area', () => {
    expect(selectContributorNavigationHasEntry('customer', 'networks')(root)).toBe(true);
    expect(selectContributorNavigationHasEntry('admin', 'networks')(root)).toBe(false);
    expect(selectContributorNavigationHasEntry('customer', 'other')(root)).toBe(false);
  });
});
