import { alertErrorMessage, deliveryErrorText } from './alert-errors.labels';

describe('alert errors', () => {
  it('has a text for every delivery error', () => {
    const errors = [
      'rate_limited',
      'channel_disabled',
      'channel_unconfirmed',
      'no_address',
      'address_refused',
      'rejected',
      'timeout',
      'unreachable',
      'internal',
    ];

    expect(new Set(errors.map(deliveryErrorText)).size).toBe(errors.length);
  });

  it('translates known API errors and passes others on', () => {
    expect(alertErrorMessage({ error: { code: 'code_invalid' } })).toBe('The code is not correct.');
    expect(alertErrorMessage({ error: { message: ['a', 'b'] } })).toBe('a\nb');
    expect(alertErrorMessage({ error: { message: 'Nope' } })).toBe('Nope');
    expect(alertErrorMessage(new Error('x'))).toContain('request failed');
  });
});
