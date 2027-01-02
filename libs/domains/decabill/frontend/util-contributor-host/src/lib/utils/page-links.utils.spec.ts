import { contributorPageLink, recordTabLink } from './page-links.utils';

describe('links to pages of contributors', () => {
  it('lead to the page of the area', () => {
    expect(contributorPageLink('customer', 'swarms')).toEqual(['/addons', 'swarms']);
    expect(contributorPageLink('admin', 'swarms')).toEqual(['/administration', 'extensions', 'swarms']);
  });

  it('open a tab of a record', () => {
    expect(recordTabLink('customer', 'swarms', 's1', 'volumes')).toEqual({
      commands: ['/addons', 'swarms', 's1'],
      queryParams: { tab: 'volumes' },
    });
  });
});
