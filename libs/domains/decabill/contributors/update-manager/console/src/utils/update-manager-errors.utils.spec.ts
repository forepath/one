import { normalizeUpdateManagerError } from './update-manager-errors.utils';

describe('normalizeUpdateManagerError', () => {
  it('prefers the message of the API', () => {
    expect(normalizeUpdateManagerError({ error: { message: 'Another task runs' } })).toBe('Another task runs');
    expect(normalizeUpdateManagerError({ error: { message: ['first', 'second'] } })).toBe('first');
    expect(normalizeUpdateManagerError(new Error('offline'))).toBe('offline');
    expect(normalizeUpdateManagerError('plain')).toBe('plain');
    expect(normalizeUpdateManagerError({})).toBe('An unexpected error occurred');
  });
});
