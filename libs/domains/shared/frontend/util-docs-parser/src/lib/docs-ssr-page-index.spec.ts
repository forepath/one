import { createDocsSsrPageIndex } from './docs-ssr-page-index';

describe('createDocsSsrPageIndex', () => {
  it('maps docs paths to title and summary', () => {
    const index = createDocsSsrPageIndex({
      entries: [
        { path: '/docs', title: 'Agenstra Documentation', summary: 'Welcome', content: 'ignored' },
        { path: '/docs/ai-agents/', title: 'AI Agents' },
      ],
    });

    expect(index.get('/docs')).toEqual({ title: 'Agenstra Documentation', summary: 'Welcome' });
    expect(index.get('/docs/ai-agents')).toEqual({ title: 'AI Agents', summary: '' });
  });

  it('skips malformed and foreign entries', () => {
    const index = createDocsSsrPageIndex({
      entries: [null, { path: '/search', title: 'x' }, { path: 42, title: 'x' }, { path: '/docs/x' }],
    });

    expect(index.size).toBe(0);
  });

  it('is empty for anything that is not an index', () => {
    expect(createDocsSsrPageIndex(null).size).toBe(0);
    expect(createDocsSsrPageIndex({ entries: 'x' }).size).toBe(0);
  });
});
