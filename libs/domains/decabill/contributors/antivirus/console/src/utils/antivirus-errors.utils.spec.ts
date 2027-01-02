import { normalizeAntivirusError } from './antivirus-errors.utils';

describe('normalizeAntivirusError', () => {
  it('prefers the message of the server', () => {
    expect(normalizeAntivirusError({ error: { message: 'A scan is running' } })).toBe('A scan is running');
    expect(normalizeAntivirusError({ error: { message: ['paths must be absolute', 'x'] } })).toBe(
      'paths must be absolute',
    );
  });

  it('falls back to the error itself, then to a general text', () => {
    expect(normalizeAntivirusError(new Error('offline'))).toBe('offline');
    expect(normalizeAntivirusError({})).toBe('An unexpected error occurred');
  });
});
