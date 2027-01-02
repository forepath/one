import { networkErrorMessage } from './network-errors.labels';

describe('networkErrorMessage', () => {
  it('translates known error codes and falls back to the message', () => {
    expect(networkErrorMessage({ error: { code: 'NETWORK_PRESET_IN_USE', message: 'x' } })).toContain(
      'use this preset',
    );
    expect(networkErrorMessage({ error: { message: ['a', 'b'] } })).toBe('a\nb');
    expect(networkErrorMessage({ error: { message: 'Port is invalid' } })).toBe('Port is invalid');
    expect(networkErrorMessage(null)).toBe('The request failed. Please try again.');
  });

  it('says how long to wait after a failed rollout', () => {
    expect(networkErrorMessage({ error: { code: 'NETWORK_PRESET_COOLDOWN', retryAfterSeconds: 601 } })).toContain(
      '11 min',
    );
  });
});
