import { getDocsSiteOrigin, resolveDocsCanonicalPath } from './docs-canonical-url';
import { normalizeDocsRoutePath } from './utils/docs-route-path';

describe('normalizeDocsRoutePath', () => {
  it.each([
    ['/docs/ai-agents/agents', '/docs/ai-agents/agents'],
    ['/docs/ai-agents/agents/', '/docs/ai-agents/agents'],
    ['/docs/ai-agents/README?x=1#top', '/docs/ai-agents'],
    ['/agenstra/ai-agents', '/docs/ai-agents'],
    ['/agenstra', '/docs'],
    ['/framework/x', '/docs/x'],
    ['/', '/docs'],
    ['/something-else', '/docs'],
  ])('%s → %s', (url, expected) => {
    expect(normalizeDocsRoutePath(url, 'agenstra')).toBe(expected);
  });

  it('uses the content root for legacy prefixes', () => {
    expect(normalizeDocsRoutePath('/decabill/billing', 'decabill')).toBe('/docs/billing');
  });
});

describe('resolveDocsCanonicalPath', () => {
  it('keeps the search page and maps everything else to its docs path', () => {
    expect(resolveDocsCanonicalPath('/search?q=agents', 'agenstra')).toBe('/search');
    expect(resolveDocsCanonicalPath('/agenstra/ai-agents', 'agenstra')).toBe('/docs/ai-agents');
  });
});

describe('getDocsSiteOrigin', () => {
  it('builds the docs host of a product', () => {
    expect(getDocsSiteOrigin('decabill')).toBe('https://docs.decabill.com');
  });
});
