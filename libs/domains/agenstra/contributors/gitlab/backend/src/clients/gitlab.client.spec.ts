import { conn, json } from '../testing/gitlab.testing';

import { GitLabClient } from './gitlab.client';

describe('GitLabClient', () => {
  const client = new GitLabClient();

  afterEach(() => jest.restoreAllMocks());

  it('signs in with the access token', async () => {
    const fetchMock = jest.spyOn(global, 'fetch').mockResolvedValue(json({ id: 1 }));

    await expect(client.getJson(conn(), 'load user', '/user')).resolves.toEqual({ id: 1 });
    await client.send(conn(), 'cancel pipeline', '/x', { method: 'POST' });

    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      'https://gitlab.com/api/v4/user',
      'https://gitlab.com/api/v4/x',
    ]);
    expect(fetchMock.mock.calls[1][1]).toMatchObject({
      method: 'POST',
      headers: { 'PRIVATE-TOKEN': 'glpat-secretsecretsecret' },
    });
  });

  it('refuses a connection without a token', () => {
    expect(() => client.headersOf(conn({ secrets: {} }))).toThrow('GitLab connection has no access token configured');
  });
});
