import { isPlainJsonObject } from './plain-object.utils';

describe('isPlainJsonObject', () => {
  it('accepts objects only', () => {
    expect(isPlainJsonObject({})).toBe(true);
    expect([null, undefined, [], 'a', 1].some(isPlainJsonObject)).toBe(false);
  });
});
