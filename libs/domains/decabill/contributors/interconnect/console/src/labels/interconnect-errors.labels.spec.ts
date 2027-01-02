import { normalizeInterconnectError } from './interconnect-errors.labels';

describe('normalizeInterconnectError', () => {
  it('localizes known error codes and falls back to the API message', () => {
    expect(normalizeInterconnectError({ error: { code: 'INTERCONNECT_READ_ONLY', message: 'x' } })).toBe(
      'Private networks are read-only for your account.',
    );
    expect(
      normalizeInterconnectError({ error: { code: 'INTERCONNECT_LIMIT_REACHED', message: 'At most 10 networks' } }),
    ).toBe('The limit for this has been reached. (At most 10 networks)');
    expect(
      normalizeInterconnectError({ error: { code: 'INTERCONNECT_DYNAMIC_NETWORK_CONFLICT', message: 'raw' } }),
    ).toContain('only one network with dynamic routing');
    expect(normalizeInterconnectError({ error: { message: ['name must be shorter'] } })).toBe('name must be shorter');
    expect(normalizeInterconnectError({ error: { code: 'OTHER', message: 'Plain' } })).toBe('Plain');
    expect(normalizeInterconnectError(new Error('boom'))).toBe('boom');
    expect(normalizeInterconnectError(undefined)).toBe('An unexpected error occurred.');
  });
});
