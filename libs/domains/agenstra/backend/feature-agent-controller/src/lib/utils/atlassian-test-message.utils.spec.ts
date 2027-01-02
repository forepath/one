import { sanitizeAtlassianTestMessage } from './atlassian-test-message.utils';

describe('sanitizeAtlassianTestMessage', () => {
  it('flattens and bounds messages', () => {
    expect(sanitizeAtlassianTestMessage('a\nb')).toBe('a b');
    expect(sanitizeAtlassianTestMessage('x'.repeat(600))?.length).toBe(512);
    expect(sanitizeAtlassianTestMessage(undefined)).toBeNull();
  });
});
