import { record, text } from './json.utils';

describe('json.utils', () => {
  it('takes only objects as records', () => {
    expect(record({ a: 1 })).toEqual({ a: 1 });
    expect([null, undefined, 'a', 1, ['a']].map(record)).toEqual([{}, {}, {}, {}, {}]);
  });

  it('takes only strings as texts', () => {
    expect(['a', 1, null, {}].map(text)).toEqual(['a', '', '', '']);
  });
});
