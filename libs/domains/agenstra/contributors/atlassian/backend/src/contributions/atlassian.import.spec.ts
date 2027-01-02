import { ExternalImportKind } from '@forepath/agenstra/backend/util-contributor-host';

import {
  appConnection,
  answer,
  AtlassianTestServices,
  confluenceConfig,
  jiraConfig,
  tokenConnection,
} from '../testing/atlassian.testing';
import { atlassianFetchJson } from '../utils/atlassian-rest.utils';

jest.mock('../utils/atlassian-rest.utils', () => ({
  ...jest.requireActual('../utils/atlassian-rest.utils'),
  atlassianFetchJson: jest.fn(),
}));

const fetchMock = atlassianFetchJson as jest.Mock;

describe('AtlassianImport', () => {
  let services: AtlassianTestServices;

  beforeEach(() => {
    fetchMock.mockReset();
    services = new AtlassianTestServices();
    services.connections.findEntity.mockResolvedValue(tokenConnection());
  });

  it('has the key that is stored with the imports', () => {
    expect(services.import.getType()).toBe('atlassian');
  });

  describe('testConnection', () => {
    it('checks Jira with Basic auth against the site for token connections', async () => {
      services.connections.findEntity.mockResolvedValue(
        tokenConnection({ baseUrl: 'https://example.atlassian.net/wiki' }),
      );
      fetchMock.mockResolvedValue(answer({}));

      await expect(services.import.testConnection('conn-1')).resolves.toEqual({ ok: true });

      const [url, init] = fetchMock.mock.calls[0];

      expect(url).toBe('https://example.atlassian.net/rest/api/3/myself');
      expect(init.headers.Authorization).toBe(`Basic ${Buffer.from('a@b.com:tok').toString('base64')}`);
    });

    it('falls back to Confluence when Jira rejects the credentials', async () => {
      fetchMock.mockResolvedValueOnce(answer(null, 403)).mockResolvedValueOnce(answer({}));

      await expect(services.import.testConnection('conn-1')).resolves.toEqual({
        ok: true,
        message: 'Confluence reachable; Jira HTTP 403',
      });
      expect(fetchMock.mock.calls[1][0]).toBe('https://example.atlassian.net/wiki/rest/api/space?limit=1');
    });

    it('fails when neither of them accepts the credentials', async () => {
      fetchMock.mockResolvedValueOnce(answer(null, 401)).mockResolvedValueOnce(answer(null, 403));

      await expect(services.import.testConnection('conn-1')).resolves.toEqual({
        ok: false,
        message: 'Jira HTTP 401, Confluence HTTP 403',
      });
    });

    it('fails for an unknown connection', async () => {
      services.connections.findEntity.mockResolvedValue(null);

      await expect(services.import.testConnection('conn-1')).resolves.toEqual({
        ok: false,
        message: 'Connection not found',
      });
    });

    it('uses the API gateway with a bearer token for app connections', async () => {
      services.connections.findEntity.mockResolvedValue(appConnection({ cloudId: null }));
      fetchMock
        .mockResolvedValueOnce(answer({ cloudId: 'cloud-1' }))
        .mockResolvedValueOnce(answer({ access_token: 'at', expires_in: 3600 }))
        .mockResolvedValueOnce(answer({}));

      await expect(services.import.testConnection('conn-1')).resolves.toEqual({ ok: true });

      const [url, init] = fetchMock.mock.calls[2];

      expect(url).toBe('https://api.atlassian.com/ex/jira/cloud-1/rest/api/3/myself');
      expect(init.headers.Authorization).toBe('Bearer at');
    });

    it('reports failures without leaking secrets', async () => {
      services.connections.findEntity.mockResolvedValue(appConnection());
      fetchMock.mockResolvedValueOnce({
        ok: false,
        status: 401,
        json: { error: 'access_denied', error_description: 'secret very-secret rejected' },
        text: 'very-secret',
      });

      const result = await services.import.testConnection('conn-1');

      expect(result.ok).toBe(false);
      expect(result.message).toBe('Atlassian OAuth token request failed (HTTP 401, access_denied)');
      expect(result.message).not.toContain('very-secret');
    });
  });

  describe('runImport', () => {
    it('does nothing when imports are switched off', async () => {
      services.settings.importDisabled = true;

      const result = await services.import.runImport({ config: jiraConfig(), itemBudget: 5 });

      expect(result.errorMessage).toBe('Atlassian import disabled');
      expect(services.connections.findEntity).not.toHaveBeenCalled();
    });

    it('refuses imports of another provider', async () => {
      const result = await services.import.runImport({
        config: jiraConfig({ provider: 'not-atlassian' }),
        itemBudget: 5,
      });

      expect(result.errorMessage).toBe('Wrong provider');
    });

    it('fails without the connection', async () => {
      services.connections.findEntity.mockResolvedValue(null);

      const result = await services.import.runImport({ config: jiraConfig(), itemBudget: 5 });

      expect(result.errorMessage).toBe('Atlassian connection missing');
    });

    it('fails for an unknown kind', async () => {
      const config = jiraConfig({ importKind: 'trello' as ExternalImportKind });
      const result = await services.import.runImport({ config, itemBudget: 5 });

      expect(result.errorMessage).toBe('Unknown import kind');
    });

    it('does not call Jira when JQL is empty', async () => {
      const result = await services.import.runImport({ config: jiraConfig({ jql: '   ' }), itemBudget: 5 });

      expect(fetchMock).not.toHaveBeenCalled();
      expect(result.errorMessage).toMatch(/JQL is required/);
    });

    it('does not call Confluence when CQL is empty', async () => {
      const result = await services.import.runImport({ config: confluenceConfig({ cql: '' }), itemBudget: 5 });

      expect(fetchMock).not.toHaveBeenCalled();
      expect(result.errorMessage).toMatch(/CQL is required/);
    });

    it('returns a safe text when the request fails', async () => {
      fetchMock.mockRejectedValue(new TypeError('fetch failed for a@b.com:tok'));

      const result = await services.import.runImport({ config: jiraConfig(), itemBudget: 5 });

      expect(result).toEqual({
        processedCount: 0,
        hasMore: false,
        errorMessage: 'Atlassian request failed (network error or invalid URL)',
      });
    });

    it('paginates Confluence through the API gateway for app connections', async () => {
      services.connections.findEntity.mockResolvedValue(appConnection());
      fetchMock
        .mockResolvedValueOnce(answer({ access_token: 'at', expires_in: 3600 }))
        .mockResolvedValueOnce(
          answer({
            results: [{ id: 'p1', title: 'One', ancestors: [], body: { view: { value: '<p>x</p>' } } }],
            _links: { next: '/rest/api/content/search?cql=type%3Dpage&cursor=c1' },
          }),
        )
        .mockResolvedValueOnce(
          answer({
            results: [{ id: 'p2', title: 'Two', ancestors: [], body: { view: { value: '<p>y</p>' } } }],
            // Site-absolute link: must be re-based onto the gateway, never followed to the site with the bearer token.
            _links: { next: 'https://example.atlassian.net/wiki/rest/api/content/search?cql=type%3Dpage&cursor=c2' },
          }),
        )
        .mockResolvedValueOnce(answer({ results: [], _links: {} }));

      await services.import.runImport({ config: confluenceConfig(), itemBudget: 10 });

      const urls = fetchMock.mock.calls.map((call) => String(call[0]));

      expect(urls[0]).toBe('https://auth.atlassian.com/oauth/token');
      expect(urls[1]).toMatch(
        /^https:\/\/api\.atlassian\.com\/ex\/confluence\/cloud-1\/wiki\/rest\/api\/content\/search\?/,
      );
      expect(urls[2]).toBe(
        'https://api.atlassian.com/ex/confluence/cloud-1/wiki/rest/api/content/search?cql=type%3Dpage&cursor=c1',
      );
      expect(urls[3]).toBe(
        'https://api.atlassian.com/ex/confluence/cloud-1/wiki/rest/api/content/search?cql=type%3Dpage&cursor=c2',
      );
      expect(fetchMock.mock.calls[3][1].headers.Authorization).toBe('Bearer at');
    });
  });

  it('asks for a new access token after a connection was changed', async () => {
    services.connections.findEntity.mockResolvedValue(appConnection());
    fetchMock.mockResolvedValue(answer({ access_token: 'at', expires_in: 3600 }));
    await services.import.testConnection('conn-1');
    await services.import.testConnection('conn-1');

    const tokenRequests = (): number => fetchMock.mock.calls.filter(([url]) => url.endsWith('/oauth/token')).length;

    expect(tokenRequests()).toBe(1);

    services.import.forgetConnection('conn-1');
    await services.import.testConnection('conn-1');

    expect(tokenRequests()).toBe(2);
  });
});
