import { normalizeAtlassianBaseUrl } from './atlassian-base-url.utils';

describe('normalizeAtlassianBaseUrl', () => {
  it('trims trailing slashes', () => {
    expect(normalizeAtlassianBaseUrl('https://example.atlassian.net///')).toBe('https://example.atlassian.net');
  });

  it('strips path on Atlassian Cloud hostnames so API paths are not doubled', () => {
    expect(normalizeAtlassianBaseUrl('https://example.atlassian.net/wiki')).toBe('https://example.atlassian.net');
    expect(normalizeAtlassianBaseUrl('https://example.atlassian.net/wiki/spaces/FOO')).toBe(
      'https://example.atlassian.net',
    );
  });

  it('rejects non-http protocols', () => {
    expect(() => normalizeAtlassianBaseUrl('ftp://x')).toThrow(/http/);
  });
});
