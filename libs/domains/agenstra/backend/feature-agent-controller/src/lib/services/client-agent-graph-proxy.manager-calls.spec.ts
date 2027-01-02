import { AuthenticationType } from '@forepath/identity/backend';
import axios from 'axios';

import { createManagerProxy, recordAnswers, recordOutcome, recordRequests } from '../testing/agent-manager.testing';

import { ClientAgentGraphProxyService } from './client-agent-graph-proxy.service';

jest.mock('axios');

const request = jest.mocked(axios.request);

/** How it talks to the agent manager of a workspace, recorded from the time when it had HTTP code of its own. */
describe('ClientAgentGraphProxyService and the agent manager', () => {
  const before = process.env.REQUEST_TIMEOUT;

  beforeEach(() => delete process.env.REQUEST_TIMEOUT);

  afterEach(() => {
    if (before === undefined) delete process.env.REQUEST_TIMEOUT;
    else process.env.REQUEST_TIMEOUT = before;
  });

  it('sends the same requests', async () => {
    const service = await createManagerProxy(ClientAgentGraphProxyService);

    expect(
      await recordRequests(request, {
        getStatus: () => service.getStatus('c1', 'a/1'),
        getOverview: () => service.getOverview('c1', 'a1'),
        getDigest: () => service.getDigest('c1', 'a1'),
        getDocument: () => service.getDocument('c1', 'a1', { limit: '5' }),
        search: () => service.search('c1', 'a1', { query: 'q' }),
        getNode: () => service.getNode('c1', 'a1', { id: 'n1' }),
        getNeighbors: () => service.getNeighbors('c1', 'a1', { id: 'n1' }),
        getPath: () => service.getPath('c1', 'a1', { from: 'n1', to: 'n2' }),
        getFile: () => service.getFile('c1', 'a1', { path: 'a.ts' }),
        getReferences: () => service.getReferences('c1', 'a1'),
        refresh: () => service.refresh('c1', 'a1'),
        compose: () => service.compose('c1', { environmentIds: ['a1'] } as never),
      }),
    ).toMatchInlineSnapshot(`
      {
        "compose": "POST https://manager.test/api/graphs/compose, data {"environmentIds":["a1"],"layer":"code"}, headers {"Authorization":"Bearer key","Content-Type":"application/json"}, tls true, answers 200 404 499",
        "getDigest": "GET https://manager.test/api/agents/a1/graph/digest, headers {"Authorization":"Bearer key","Content-Type":"application/json"}, tls true, answers 200 404 499",
        "getDocument": "GET https://manager.test/api/agents/a1/graph, headers {"Authorization":"Bearer key","Content-Type":"application/json"}, params {"limit":5}, tls true, answers 200 404 499",
        "getFile": "GET https://manager.test/api/agents/a1/graph/file, headers {"Authorization":"Bearer key","Content-Type":"application/json"}, params {"path":"a.ts"}, tls true, answers 200 404 499",
        "getNeighbors": "GET https://manager.test/api/agents/a1/graph/neighbors, headers {"Authorization":"Bearer key","Content-Type":"application/json"}, params {"id":"n1"}, tls true, answers 200 404 499",
        "getNode": "GET https://manager.test/api/agents/a1/graph/nodes, headers {"Authorization":"Bearer key","Content-Type":"application/json"}, params {"id":"n1"}, tls true, answers 200 404 499",
        "getOverview": "GET https://manager.test/api/agents/a1/graph/overview, headers {"Authorization":"Bearer key","Content-Type":"application/json"}, tls true, answers 200 404 499",
        "getPath": "GET https://manager.test/api/agents/a1/graph/path, headers {"Authorization":"Bearer key","Content-Type":"application/json"}, params {"from":"n1","to":"n2"}, tls true, answers 200 404 499",
        "getReferences": "GET https://manager.test/api/agents/a1/graph/references, headers {"Authorization":"Bearer key","Content-Type":"application/json"}, params {"limit":50}, tls true, answers 200 404 499",
        "getStatus": "GET https://manager.test/api/agents/a%2F1/graph/status, headers {"Authorization":"Bearer key","Content-Type":"application/json"}, tls true, answers 200 404 499",
        "refresh": "POST https://manager.test/api/agents/a1/graph/refresh, headers {"Authorization":"Bearer key","Content-Type":"application/json"}, tls true, answers 200 404 499",
        "search": "GET https://manager.test/api/agents/a1/graph/search, headers {"Authorization":"Bearer key","Content-Type":"application/json"}, params {"query":"q"}, tls true, answers 200 404 499",
      }
    `);
  });

  it('uses REQUEST_TIMEOUT where it did before, and no encryption for plain addresses', async () => {
    const service = await createManagerProxy(ClientAgentGraphProxyService, { endpoint: 'http://manager.test' });

    process.env.REQUEST_TIMEOUT = '1234';

    expect(await recordRequests(request, { call: () => service.getStatus('c1', 'a1') })).toMatchInlineSnapshot(`
      {
        "call": "GET http://manager.test/api/agents/a1/graph/status, headers {"Authorization":"Bearer key","Content-Type":"application/json"}, tls undefined, answers 200 404 499",
      }
    `);
  });

  it('turns every answer into the same result', async () => {
    const service = await createManagerProxy(ClientAgentGraphProxyService);

    expect(await recordAnswers(request, () => service.getStatus('c1', 'a1'))).toMatchInlineSnapshot(`
      {
        "200": [
          "returns {"value":1}",
          "debug: Proxying graph request to https://manager.test/api/agents/a1/graph/status for client c1",
        ],
        "400": [
          "throws BadRequestException {"message":"m400","error":"Bad Request","statusCode":400}",
          "debug: Proxying graph request to https://manager.test/api/agents/a1/graph/status for client c1",
          "error: Request to https://manager.test/api/agents/a1/graph/status failed with status 400: m400",
        ],
        "400 of the isolation": [
          "throws BadRequestException {"message":"no runtime","error":"Bad Request","statusCode":400}",
          "debug: Proxying graph request to https://manager.test/api/agents/a1/graph/status for client c1",
          "error: Request to https://manager.test/api/agents/a1/graph/status failed with status 400: no runtime",
        ],
        "401": [
          "throws BadRequestException {"message":"Request failed: m401","error":"Bad Request","statusCode":400}",
          "debug: Proxying graph request to https://manager.test/api/agents/a1/graph/status for client c1",
          "error: Request to https://manager.test/api/agents/a1/graph/status failed with status 401: m401",
        ],
        "404": [
          "throws NotFoundException {"message":"m404","error":"Not Found","statusCode":404}",
          "debug: Proxying graph request to https://manager.test/api/agents/a1/graph/status for client c1",
          "error: Request to https://manager.test/api/agents/a1/graph/status failed with status 404: m404",
        ],
        "409": [
          "throws BadRequestException {"message":"Request failed: m409","error":"Bad Request","statusCode":400}",
          "debug: Proxying graph request to https://manager.test/api/agents/a1/graph/status for client c1",
          "error: Request to https://manager.test/api/agents/a1/graph/status failed with status 409: m409",
        ],
        "416": [
          "throws BadRequestException {"message":"Request failed: m416","error":"Bad Request","statusCode":400}",
          "debug: Proxying graph request to https://manager.test/api/agents/a1/graph/status for client c1",
          "error: Request to https://manager.test/api/agents/a1/graph/status failed with status 416: m416",
        ],
        "422 without a message": [
          "throws BadRequestException {"message":"Request failed: Request failed","error":"Bad Request","statusCode":400}",
          "debug: Proxying graph request to https://manager.test/api/agents/a1/graph/status for client c1",
          "error: Request to https://manager.test/api/agents/a1/graph/status failed with status 422: Request failed",
        ],
        "never sent": [
          "throws BadRequestException {"message":"Request setup failed: Invalid URL","error":"Bad Request","statusCode":400}",
          "debug: Proxying graph request to https://manager.test/api/agents/a1/graph/status for client c1",
          "error: Error setting up request to https://manager.test/api/agents/a1/graph/status: Invalid URL",
        ],
        "no connection": [
          "throws BadRequestException {"message":"Failed to connect to client endpoint: ECONNREFUSED","error":"Bad Request","statusCode":400}",
          "debug: Proxying graph request to https://manager.test/api/agents/a1/graph/status for client c1",
          "error: No response received from https://manager.test/api/agents/a1/graph/status: ECONNREFUSED",
        ],
        "thrown 400": [
          "throws BadRequestException {"message":"m400","error":"Bad Request","statusCode":400}",
          "debug: Proxying graph request to https://manager.test/api/agents/a1/graph/status for client c1",
          "error: Request to https://manager.test/api/agents/a1/graph/status failed (HTTP 400): m400",
        ],
        "thrown 404": [
          "throws NotFoundException {"message":"m404","error":"Not Found","statusCode":404}",
          "debug: Proxying graph request to https://manager.test/api/agents/a1/graph/status for client c1",
          "error: Request to https://manager.test/api/agents/a1/graph/status failed (HTTP 404): m404",
        ],
        "thrown 409": [
          "throws BadRequestException {"message":"Request failed: m409","error":"Bad Request","statusCode":400}",
          "debug: Proxying graph request to https://manager.test/api/agents/a1/graph/status for client c1",
          "error: Request to https://manager.test/api/agents/a1/graph/status failed (HTTP 409): m409",
        ],
        "thrown 500": [
          "throws BadRequestException {"message":"Request failed: m500","error":"Bad Request","statusCode":400}",
          "debug: Proxying graph request to https://manager.test/api/agents/a1/graph/status for client c1",
          "error: Request to https://manager.test/api/agents/a1/graph/status failed (HTTP 500): m500",
        ],
        "thrown 503 without a message": [
          "throws BadRequestException {"message":"Request failed: Request failed with status code","error":"Bad Request","statusCode":400}",
          "debug: Proxying graph request to https://manager.test/api/agents/a1/graph/status for client c1",
          "error: Request to https://manager.test/api/agents/a1/graph/status failed (HTTP 503): Request failed with status code",
        ],
        "too slow": [
          "throws BadRequestException {"message":"Failed to connect to client endpoint: timeout of 5ms","error":"Bad Request","statusCode":400}",
          "debug: Proxying graph request to https://manager.test/api/agents/a1/graph/status for client c1",
          "error: No response received from https://manager.test/api/agents/a1/graph/status: timeout of 5ms",
        ],
        "without a reason": [
          "throws BadRequestException {"message":"Request setup failed: ","error":"Bad Request","statusCode":400}",
          "debug: Proxying graph request to https://manager.test/api/agents/a1/graph/status for client c1",
          "error: Error setting up request to https://manager.test/api/agents/a1/graph/status: ",
        ],
      }
    `);
  });

  it('signs in like before', async () => {
    const tokens = { oidcIssuer: 'https://login.test', oidcClientId: 'id', oidcClientSecret: 'secret' };
    const withToken = await createManagerProxy(ClientAgentGraphProxyService, {
      authenticationType: AuthenticationType.OIDC,
      ...tokens,
    });

    request.mockClear();
    request.mockResolvedValue({ status: 200, data: {}, headers: {} });

    {
      const service = withToken;

      await service.getStatus('c1', 'a1');
    }

    expect(request.mock.calls[0][0].headers).toMatchObject({ Authorization: 'Bearer token' });
    request.mockClear();

    const refused: string[] = [];

    for (const workspace of [
      { apiKey: undefined },
      { authenticationType: AuthenticationType.MTLS },
      { authenticationType: 'other' as AuthenticationType },
      { endpoint: 'http://127.0.0.1:3000' },
    ]) {
      const service = await createManagerProxy(ClientAgentGraphProxyService, workspace);

      refused.push(...(await recordOutcome(() => service.getStatus('c1', 'a1'))));
    }

    expect(refused).toMatchInlineSnapshot(`
      [
        "throws BadRequestException {"message":"API key is not configured for this client","error":"Bad Request","statusCode":400}",
        "throws BadRequestException {"message":"Client certificate is not configured for this client","error":"Bad Request","statusCode":400}",
        "throws BadRequestException {"message":"Unsupported authentication type: other","error":"Bad Request","statusCode":400}",
        "throws BadRequestException {"message":"Client endpoint must not target private or loopback IP ranges","error":"Bad Request","statusCode":400}",
      ]
    `);
    expect(request).not.toHaveBeenCalled();
  });
});
