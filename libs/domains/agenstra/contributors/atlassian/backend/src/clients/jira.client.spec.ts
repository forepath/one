import { answer, TOKEN_CONTEXT } from '../testing/atlassian.testing';
import { atlassianFetchJson } from '../utils/atlassian-rest.utils';

import { JiraClient } from './jira.client';

jest.mock('../utils/atlassian-rest.utils', () => ({
  ...jest.requireActual('../utils/atlassian-rest.utils'),
  atlassianFetchJson: jest.fn(),
}));

const fetchMock = atlassianFetchJson as jest.Mock;

describe('JiraClient', () => {
  const client = new JiraClient();
  const issues = (count: number): object[] => Array.from({ length: count }, (_, index) => ({ key: `FOO-${index}` }));

  beforeEach(() => fetchMock.mockReset());

  it('reads page after page until all issues are there', async () => {
    fetchMock
      .mockResolvedValueOnce(answer({ issues: issues(100), total: 120, startAt: 0 }))
      .mockResolvedValueOnce(answer({ issues: issues(20), total: 120, startAt: 100 }));

    const found = await client.listIssues(TOKEN_CONTEXT, 'project = FOO');

    expect('items' in found && found.items).toHaveLength(120);
    expect(fetchMock.mock.calls.map(([, init]) => JSON.parse(init.body).startAt)).toEqual([0, 100]);
    expect(fetchMock.mock.calls[0][0]).toBe('https://example.atlassian.net/rest/api/3/search');
    expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe('Basic abc');
  });

  it('reads the issues of a board and stops at a short page without a total', async () => {
    fetchMock.mockResolvedValue(answer({ issues: issues(3) }));

    const found = await client.listBoardIssues(TOKEN_CONTEXT, 7, 'project = FOO');
    const url = new URL(fetchMock.mock.calls[0][0]);

    expect('items' in found && found.items).toHaveLength(3);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(url.pathname).toBe('/rest/agile/1.0/board/7/issue');
    expect(url.searchParams.get('jql')).toBe('project = FOO');
  });

  it('returns the status of a failed request', async () => {
    fetchMock.mockResolvedValue(answer(null, 403));

    await expect(client.listIssues(TOKEN_CONTEXT, 'x')).resolves.toEqual({ errorMessage: 'Jira search HTTP 403' });
    await expect(client.listBoardIssues(TOKEN_CONTEXT, 7, 'x')).resolves.toEqual({
      errorMessage: 'Jira board issues HTTP 403',
    });
  });
});
