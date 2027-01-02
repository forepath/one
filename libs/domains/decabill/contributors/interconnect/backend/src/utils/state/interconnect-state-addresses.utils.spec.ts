import { collapseCidrs } from './interconnect-state-addresses.utils';
describe('interconnect-state-addresses.utils', () => {
  it('collapses nested ranges and duplicates', () => {
    expect(collapseCidrs(['10.0.0.1/32', '10.0.0.0/24', '10.0.0.0/24', 'fd00::1/128', 'bad'])).toEqual([
      '10.0.0.0/24',
      'fd00::1/128',
    ]);
  });
});
