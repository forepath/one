import { hasMarker } from './interconnect-tooling.utils';

it('interconnect-tooling.utils finds a marker only on a line of its own', () => {
  expect(hasMarker('log\n  DONE \nmore', 'DONE')).toBe(true);
  expect(hasMarker('not DONE yet', 'DONE')).toBe(false);
  expect(hasMarker(undefined, 'DONE')).toBe(false);
});
