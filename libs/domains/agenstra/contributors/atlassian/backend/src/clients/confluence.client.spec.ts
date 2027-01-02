import { answer, TOKEN_CONTEXT } from '../testing/atlassian.testing';
import { atlassianFetchJson } from '../utils/atlassian-rest.utils';

import { ConfluenceClient } from './confluence.client';

jest.mock('../utils/atlassian-rest.utils', () => ({
  ...jest.requireActual('../utils/atlassian-rest.utils'),
  atlassianFetchJson: jest.fn(),
}));

const fetchMock = atlassianFetchJson as jest.Mock;

describe('ConfluenceClient', () => {
  const client = new ConfluenceClient();
  const pages = (count: number): object[] => Array.from({ length: count }, (_, index) => ({ id: String(index) }));

  beforeEach(() => fetchMock.mockReset());

  it('resolves the next page of Confluence Cloud under /wiki', async () => {
    fetchMock
      .mockResolvedValueOnce(
        answer({
          results: pages(1),
          _links: { next: '/rest/api/content/search?cql=type%3Dpage&limit=100&cursor=c1' },
        }),
      )
      .mockResolvedValueOnce(answer({ results: [], _links: {} }));

    await expect(client.listPages(TOKEN_CONTEXT, 'type = page', 5)).resolves.toEqual({
      items: [{ id: '0' }],
      truncated: false,
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(String(fetchMock.mock.calls[0][0])).toContain('/wiki/rest/api/content/search');
    expect(String(fetchMock.mock.calls[1][0])).toBe(
      'https://example.atlassian.net/wiki/rest/api/content/search?cql=type%3Dpage&limit=100&cursor=c1',
    );
  });

  it('stops when the next page is the current one', async () => {
    fetchMock.mockImplementation(async (url: string) => answer({ results: pages(1), _links: { next: url } }));

    await expect(client.listPages(TOKEN_CONTEXT, 'type = page', 5)).resolves.toMatchObject({ truncated: false });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('reads at most forty times the budget', async () => {
    let cursor = 0;

    fetchMock.mockImplementation(async () =>
      answer({ results: pages(100), _links: { next: `/rest/api/content/search?cursor=${++cursor}` } }),
    );

    const found = await client.listPages(TOKEN_CONTEXT, 'type = page', 5);

    expect(found).toMatchObject({ truncated: true });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('returns the status of a failed request', async () => {
    fetchMock.mockResolvedValue(answer(null, 401));

    await expect(client.listPages(TOKEN_CONTEXT, 'type = page', 5)).resolves.toEqual({
      errorMessage: 'Confluence search HTTP 401',
    });
  });
});
