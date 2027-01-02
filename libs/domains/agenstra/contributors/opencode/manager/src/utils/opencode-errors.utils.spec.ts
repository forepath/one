import { formatOpenCodeError } from './opencode-errors.utils';

describe('formatOpenCodeError', () => {
  it.each([
    [null, 'unknown error'],
    ['plain', 'plain'],
    [new Error('thrown'), 'thrown'],
    [{ message: 'direct' }, 'direct'],
    [{ data: { message: 'nested' } }, 'nested'],
    [{ code: 1 }, '{"code":1}'],
    [7, '7'],
  ])('reads %p', (error, message) => {
    expect(formatOpenCodeError(error)).toBe(message);
  });
});
