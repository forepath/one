import { ECB_SAMPLE } from '../testing/ecb-feed.testing';

import { parseEcbFeed } from './ecb-feed.utils';

describe('parseEcbFeed', () => {
  it('reads currency/rate pairs per day and skips malformed dates, codes and rates', () => {
    expect(parseEcbFeed(ECB_SAMPLE)).toEqual([
      { currency: 'USD', date: '2026-03-06', rate: 1.08 },
      { currency: 'JPY', date: '2026-03-06', rate: 161.52 },
      { currency: 'GBP', date: '2026-03-06', rate: 0.8412 },
      { currency: 'USD', date: '2026-03-05', rate: 1.075 },
    ]);
  });

  it('returns nothing for a feed without the cube structure', () => {
    expect(parseEcbFeed('<Envelope><subject>x</subject></Envelope>')).toEqual([]);
  });
});
