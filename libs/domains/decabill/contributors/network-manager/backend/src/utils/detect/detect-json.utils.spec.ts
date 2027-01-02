import { asNumber, asRecord, asString, parseJsonArray } from './detect-json.utils';

describe('JSON of a server', () => {
  it('is an empty list when a tool printed something else', () => {
    expect([undefined, '', 'command not found', '{"a":1}'].map(parseJsonArray)).toEqual([[], [], [], []]);
    expect(parseJsonArray('[{"a":1}, 2, null]')).toEqual([{ a: 1 }]);
  });

  it('only gives values of the expected kind', () => {
    expect([asString('eth0'), asString(''), asString(1)]).toEqual(['eth0', null, null]);
    expect([asNumber(0), asNumber('1'), asNumber(Number.NaN)]).toEqual([0, null, null]);
    expect([asRecord({ a: 1 }), asRecord([1]), asRecord(null)]).toEqual([{ a: 1 }, null, null]);
  });
});
