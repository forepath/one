import { readRequestError } from './request-errors.utils';

describe('readRequestError', () => {
  it('prefers what the server says', () => {
    expect(readRequestError({ error: { message: 'It runs' }, message: 'Http failure' })).toBe('It runs');
    expect(readRequestError({ error: { message: ['a', 'b'] } })).toBe('a, b');
    expect(readRequestError({ error: null, message: 'Http failure' })).toBe('Http failure');
    expect(readRequestError(undefined)).toBe('Failed to load spool jobs');
  });
});
