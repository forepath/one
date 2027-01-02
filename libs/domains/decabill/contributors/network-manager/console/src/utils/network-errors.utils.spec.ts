import { normalizeNetworkManagerError } from './network-errors.utils';

describe('normalizeNetworkManagerError', () => {
  it('normalizes errors', () => {
    expect(normalizeNetworkManagerError(new Error('boom'))).toBe('boom');
    expect(normalizeNetworkManagerError({})).toBe('An unexpected error occurred');
  });
});
