import { getRequestErrorMessage } from './request-error.utils';

describe('getRequestErrorMessage', () => {
  it('prefers what the server says', () => {
    expect(getRequestErrorMessage({ error: { message: 'Forbidden resource' } }, 'Failed')).toBe('Forbidden resource');
    expect(getRequestErrorMessage({ error: { message: ['a', 'b'] } }, 'Failed')).toBe('a, b');
  });

  it('uses the given text otherwise', () => {
    for (const error of [null, new Error('offline'), { error: 'text' }, { error: { message: '' } }, { error: null }]) {
      expect(getRequestErrorMessage(error, 'Failed')).toBe('Failed');
    }
  });
});
