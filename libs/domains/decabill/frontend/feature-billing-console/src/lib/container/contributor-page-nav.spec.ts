import { fpcSidebarNavEntries } from '@forepath/shared/frontend/ui-components';

import type { ContributorNavItem } from '../contributors/contributor-ui.types';

import { extensionsNavItems, isContributorPageUrl } from './contributor-page-nav';

function item(link: string[]): ContributorNavItem {
  return { routerLink: link, activePaths: [link.join('/')], icon: 'bi-star', label: 'L', title: 'T' };
}

describe('contributor page navigation helpers', () => {
  it('detects add-on page URLs (main mask)', () => {
    expect(isContributorPageUrl('/addons/networks')).toBe(true);
    expect(isContributorPageUrl('/addons/networks/abc?tab=1')).toBe(true);
    expect(isContributorPageUrl('/administration/extensions/networks')).toBe(true);
    expect(isContributorPageUrl('/xyz')).toBe(false);
    expect(isContributorPageUrl('/subscriptions/x/1')).toBe(false);
  });

  it('merges static and add-on items without duplicate links', () => {
    const staticItem = item(['/administration', 'legacy']);
    const addon = item(['/administration', 'extensions', 'networks']);
    const duplicate = item(['/administration', 'legacy']);

    expect(extensionsNavItems([staticItem], [addon, duplicate])).toEqual([staticItem, addon]);
  });

  it('keeps the Extensions area hidden while it has no item', () => {
    const group = (items: ContributorNavItem[]) => ({
      key: 'extensions',
      icon: 'bi-plugin',
      title: 'Extensions',
      label: 'Extensions',
      items,
    });

    expect(fpcSidebarNavEntries([group(extensionsNavItems([], []))])).toEqual([]);

    const single = fpcSidebarNavEntries([
      group(extensionsNavItems([], [item(['/administration', 'extensions', 'a'])])),
    ]);

    expect(single).toEqual([expect.objectContaining({ kind: 'item', key: 'extensions' })]);

    const both = fpcSidebarNavEntries([
      group(extensionsNavItems([item(['/administration', 's'])], [item(['/administration', 'extensions', 'a'])])),
    ]);

    expect(both).toEqual([expect.objectContaining({ kind: 'group', key: 'extensions' })]);
  });
});
