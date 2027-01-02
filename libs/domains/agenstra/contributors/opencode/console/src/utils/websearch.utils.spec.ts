import { isWebsearchOn } from './websearch.utils';

describe('isWebsearchOn', () => {
  it('is off without a value', () => {
    expect([undefined, false, true, {}].map((value) => isWebsearchOn(value))).toEqual([false, false, true, true]);
  });
});
