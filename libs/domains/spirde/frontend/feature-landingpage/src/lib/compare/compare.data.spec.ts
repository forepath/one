import { COMPARE_NAV_ITEMS } from '../container/nav-items';

import { COMPARE_PAGES, SPIRDE_CELLS } from './compare.data';
import { COMPARE_DIMENSIONS } from './compare.model';

describe('comparison data', () => {
  it('rates every topic for Spirde and every alternative', () => {
    for (const cells of [SPIRDE_CELLS, ...COMPARE_PAGES.map((page) => page.cells)]) {
      expect(Object.keys(cells).sort()).toEqual([...COMPARE_DIMENSIONS].sort());
    }
  });

  it('is in the menu', () => {
    expect(COMPARE_NAV_ITEMS.map((item) => item.routerLink)).toEqual([
      '/what-is-an-msp',
      ...COMPARE_PAGES.map((page) => `/compare/${page.slug}`),
    ]);
  });
});
