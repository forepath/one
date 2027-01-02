import { AtlassianAuthError } from '../types/atlassian-auth.types';

import { networkErrorKind, oauthErrorCode, safeErrorMessage } from './atlassian-errors.utils';

const aborted = Object.assign(new Error('aborted'), { name: 'AbortError' });

describe('atlassian-errors.utils', () => {
  it('only names the category of network errors', () => {
    expect(networkErrorKind(aborted)).toBe('timeout');
    expect(networkErrorKind(new Error('connect to a@b.com:tok failed'))).toBe('network error');
  });

  it('takes the error code only when it is a plain identifier', () => {
    expect(oauthErrorCode({ error: 'invalid_client' })).toBe('invalid_client');
    expect(oauthErrorCode({ error: 'Secret abc is wrong' })).toBeNull();
    expect(oauthErrorCode(null)).toBeNull();
  });

  it('returns texts that are safe to show', () => {
    expect(safeErrorMessage(new AtlassianAuthError('Connection is missing'))).toBe('Connection is missing');
    expect(safeErrorMessage(aborted)).toBe('Atlassian request timed out');
    expect(safeErrorMessage(new TypeError('x'))).toBe('Atlassian request failed (network error or invalid URL)');
    expect(safeErrorMessage(new Error('y'.repeat(600)))).toHaveLength(500);
    expect(safeErrorMessage('plain')).toBe('plain');
  });
});
