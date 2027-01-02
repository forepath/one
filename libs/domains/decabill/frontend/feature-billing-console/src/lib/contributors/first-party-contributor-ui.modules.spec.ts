import {
  collectContributorPages,
  collectContributorRoutes,
  collectContributorTabComponents,
} from './contributor-ui.registry';
import { FIRST_PARTY_CONTRIBUTOR_UI_MODULES } from './first-party-contributor-ui.modules';

jest.mock('../billing-country-options', () => ({
  BILLING_COUNTRY_OPTIONS: [],
  getCountryDisplayName: (code: string) => code,
}));

describe('FIRST_PARTY_CONTRIBUTOR_UI_MODULES', () => {
  it('only name providers and stacks, every tab and page comes from a library of its own', () => {
    expect(FIRST_PARTY_CONTRIBUTOR_UI_MODULES).toHaveLength(14);
    expect(collectContributorRoutes(FIRST_PARTY_CONTRIBUTOR_UI_MODULES)).toEqual({ customer: [], admin: [] });
    expect(collectContributorPages(FIRST_PARTY_CONTRIBUTOR_UI_MODULES)).toEqual({ customer: {}, admin: {} });
    expect(collectContributorTabComponents(FIRST_PARTY_CONTRIBUTOR_UI_MODULES)).toEqual({});
  });
});
