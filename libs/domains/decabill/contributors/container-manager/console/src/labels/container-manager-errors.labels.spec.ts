import { normalizeContainerManagerError } from './container-manager-errors.labels';

describe('normalizeContainerManagerError', () => {
  it('prefers known codes, then the message of the API', () => {
    expect(normalizeContainerManagerError({ error: { code: 'CONTAINER_COMPOSE_BUSY', message: 'busy' } })).toBe(
      'Too many compose files are being read at the moment. Try again shortly.',
    );
    expect(normalizeContainerManagerError({ error: { message: ['first', 'second'] } })).toBe('first');
    expect(normalizeContainerManagerError({ error: { message: 'only' }, message: 'Http failure' })).toBe('only');
  });

  it('falls back to the error itself', () => {
    expect(normalizeContainerManagerError(new Error('boom'))).toBe('boom');
    expect(normalizeContainerManagerError('text')).toBe('text');
    expect(normalizeContainerManagerError({ message: 'Http failure' })).toBe('Http failure');
    expect(normalizeContainerManagerError(undefined)).toBe('An unexpected error occurred');
  });
});
