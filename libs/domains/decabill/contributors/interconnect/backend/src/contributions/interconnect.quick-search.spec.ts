import { INTERCONNECT_NAVIGATION_ENTRY_ID } from '../constants/interconnect.constants';

import { INTERCONNECT_QUICK_SEARCH } from './interconnect.quick-search';

it('quick search of Interconnect finds networks on their pages, with the permission of their lists', () => {
  expect(new Set(INTERCONNECT_QUICK_SEARCH.map(({ type }) => type))).toEqual(new Set(['interconnect.network']));
  expect(new Set(INTERCONNECT_QUICK_SEARCH.flatMap(({ scopes }) => scopes))).toEqual(
    new Set(['interconnect:read', 'interconnect:admin']),
  );
  expect(new Set(INTERCONNECT_QUICK_SEARCH.map(({ page }) => page))).toEqual(
    new Set([INTERCONNECT_NAVIGATION_ENTRY_ID]),
  );
});
