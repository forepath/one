import { networksPageLink } from './interconnect-links.utils';

describe('networksPageLink', () => {
  it('leads to the networks of the own area', () => {
    expect(networksPageLink(false)).toEqual(['/addons', 'networks']);
    expect(networksPageLink(true)).toEqual(['/administration', 'extensions', 'networks']);
  });
});
