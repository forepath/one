import { AuthenticationType } from '@forepath/identity/backend';
import axios from 'axios';

import { createManagerProxy, recordAnswers, recordOutcome, recordRequests } from '../testing/agent-manager.testing';

import { ClientAgentChatsProxyService } from './client-agent-chats-proxy.service';

jest.mock('axios');

const request = jest.mocked(axios.request);

/** How it talks to the agent manager of a workspace, recorded from the time when it had HTTP code of its own. */
describe('ClientAgentChatsProxyService and the agent manager', () => {
  const before = process.env.REQUEST_TIMEOUT;

  beforeEach(() => delete process.env.REQUEST_TIMEOUT);

  afterEach(() => {
    if (before === undefined) delete process.env.REQUEST_TIMEOUT;
    else process.env.REQUEST_TIMEOUT = before;
  });

  it('sends the same requests', async () => {
    const service = await createManagerProxy(ClientAgentChatsProxyService);

    expect(
      await recordRequests(request, {
        list: () => service.list('c1', 'a1'),
        count: () => service.count('c1', 'a1'),
        create: () => service.create('c1', 'a1', { title: 't' } as never),
        get: () => service.get('c1', 'a1', 's1'),
        update: () => service.update('c1', 'a1', 's1', { title: 't' } as never),
        delete: () => service.delete('c1', 'a1', 's1'),
        listMessages: () => service.listMessages('c1', 'a1', 's1', 5, 10),
      }),
    ).toMatchInlineSnapshot(`
      {
        "count": "GET https://manager.test/api/agents/a1/chats/count, headers {"Authorization":"Bearer key","Content-Type":"application/json"}, tls true, answers 200 404 499",
        "create": "POST https://manager.test/api/agents/a1/chats, data {"title":"t"}, headers {"Authorization":"Bearer key","Content-Type":"application/json"}, tls true, answers 200 404 499",
        "delete": "DELETE https://manager.test/api/agents/a1/chats/s1, headers {"Authorization":"Bearer key","Content-Type":"application/json"}, tls true, answers 200 404 499",
        "get": "GET https://manager.test/api/agents/a1/chats/s1, headers {"Authorization":"Bearer key","Content-Type":"application/json"}, tls true, answers 200 404 499",
        "list": "GET https://manager.test/api/agents/a1/chats, headers {"Authorization":"Bearer key","Content-Type":"application/json"}, params {"limit":50,"offset":0}, tls true, answers 200 404 499",
        "listMessages": "GET https://manager.test/api/agents/a1/chats/s1/messages, headers {"Authorization":"Bearer key","Content-Type":"application/json"}, params {"limit":5,"offset":10}, tls true, answers 200 404 499",
        "update": "PUT https://manager.test/api/agents/a1/chats/s1, data {"title":"t"}, headers {"Authorization":"Bearer key","Content-Type":"application/json"}, tls true, answers 200 404 499",
      }
    `);
  });

  it('uses REQUEST_TIMEOUT where it did before, and no encryption for plain addresses', async () => {
    const service = await createManagerProxy(ClientAgentChatsProxyService, { endpoint: 'http://manager.test' });

    process.env.REQUEST_TIMEOUT = '1234';

    expect(await recordRequests(request, { call: () => service.get('c1', 'a1', 's1') })).toMatchInlineSnapshot(`
      {
        "call": "GET http://manager.test/api/agents/a1/chats/s1, headers {"Authorization":"Bearer key","Content-Type":"application/json"}, tls undefined, answers 200 404 499",
      }
    `);
  });

  it('turns every answer into the same result', async () => {
    const service = await createManagerProxy(ClientAgentChatsProxyService);

    expect(await recordAnswers(request, () => service.get('c1', 'a1', 's1'))).toMatchInlineSnapshot(`
      {
        "200": [
          "returns {"value":1}",
          "debug: Proxying chat session request to https://manager.test/api/agents/a1/chats/s1 for client c1, agent a1",
        ],
        "400": [
          "throws BadRequestException {"message":"m400","error":"Bad Request","statusCode":400}",
          "debug: Proxying chat session request to https://manager.test/api/agents/a1/chats/s1 for client c1, agent a1",
          "error: Request to https://manager.test/api/agents/a1/chats/s1 failed with status 400: m400",
        ],
        "400 of the isolation": [
          "throws BadRequestException {"message":"no runtime","error":"Bad Request","statusCode":400}",
          "debug: Proxying chat session request to https://manager.test/api/agents/a1/chats/s1 for client c1, agent a1",
          "error: Request to https://manager.test/api/agents/a1/chats/s1 failed with status 400: no runtime",
        ],
        "401": [
          "throws BadRequestException {"message":"Request failed: m401","error":"Bad Request","statusCode":400}",
          "debug: Proxying chat session request to https://manager.test/api/agents/a1/chats/s1 for client c1, agent a1",
          "error: Request to https://manager.test/api/agents/a1/chats/s1 failed with status 401: m401",
        ],
        "404": [
          "throws NotFoundException {"message":"m404","error":"Not Found","statusCode":404}",
          "debug: Proxying chat session request to https://manager.test/api/agents/a1/chats/s1 for client c1, agent a1",
          "error: Request to https://manager.test/api/agents/a1/chats/s1 failed with status 404: m404",
        ],
        "409": [
          "throws BadRequestException {"message":"Request failed: m409","error":"Bad Request","statusCode":400}",
          "debug: Proxying chat session request to https://manager.test/api/agents/a1/chats/s1 for client c1, agent a1",
          "error: Request to https://manager.test/api/agents/a1/chats/s1 failed with status 409: m409",
        ],
        "416": [
          "throws BadRequestException {"message":"Request failed: m416","error":"Bad Request","statusCode":400}",
          "debug: Proxying chat session request to https://manager.test/api/agents/a1/chats/s1 for client c1, agent a1",
          "error: Request to https://manager.test/api/agents/a1/chats/s1 failed with status 416: m416",
        ],
        "422 without a message": [
          "throws BadRequestException {"message":"Request failed: Request failed","error":"Bad Request","statusCode":400}",
          "debug: Proxying chat session request to https://manager.test/api/agents/a1/chats/s1 for client c1, agent a1",
          "error: Request to https://manager.test/api/agents/a1/chats/s1 failed with status 422: Request failed",
        ],
        "never sent": [
          "throws BadRequestException {"message":"Request setup failed: Invalid URL","error":"Bad Request","statusCode":400}",
          "debug: Proxying chat session request to https://manager.test/api/agents/a1/chats/s1 for client c1, agent a1",
          "error: Error setting up request to https://manager.test/api/agents/a1/chats/s1: Invalid URL",
        ],
        "no connection": [
          "throws BadRequestException {"message":"Failed to connect to client endpoint: ECONNREFUSED","error":"Bad Request","statusCode":400}",
          "debug: Proxying chat session request to https://manager.test/api/agents/a1/chats/s1 for client c1, agent a1",
          "error: No response received from https://manager.test/api/agents/a1/chats/s1: ECONNREFUSED",
        ],
        "thrown 400": [
          "throws BadRequestException {"message":"m400","error":"Bad Request","statusCode":400}",
          "debug: Proxying chat session request to https://manager.test/api/agents/a1/chats/s1 for client c1, agent a1",
          "error: Request to https://manager.test/api/agents/a1/chats/s1 failed (HTTP 400): m400",
        ],
        "thrown 404": [
          "throws NotFoundException {"message":"m404","error":"Not Found","statusCode":404}",
          "debug: Proxying chat session request to https://manager.test/api/agents/a1/chats/s1 for client c1, agent a1",
          "error: Request to https://manager.test/api/agents/a1/chats/s1 failed (HTTP 404): m404",
        ],
        "thrown 409": [
          "throws BadRequestException {"message":"Request failed: m409","error":"Bad Request","statusCode":400}",
          "debug: Proxying chat session request to https://manager.test/api/agents/a1/chats/s1 for client c1, agent a1",
          "error: Request to https://manager.test/api/agents/a1/chats/s1 failed (HTTP 409): m409",
        ],
        "thrown 500": [
          "throws BadRequestException {"message":"Request failed: m500","error":"Bad Request","statusCode":400}",
          "debug: Proxying chat session request to https://manager.test/api/agents/a1/chats/s1 for client c1, agent a1",
          "error: Request to https://manager.test/api/agents/a1/chats/s1 failed (HTTP 500): m500",
        ],
        "thrown 503 without a message": [
          "throws BadRequestException {"message":"Request failed: Request failed with status code","error":"Bad Request","statusCode":400}",
          "debug: Proxying chat session request to https://manager.test/api/agents/a1/chats/s1 for client c1, agent a1",
          "error: Request to https://manager.test/api/agents/a1/chats/s1 failed (HTTP 503): Request failed with status code",
        ],
        "too slow": [
          "throws BadRequestException {"message":"Failed to connect to client endpoint: timeout of 5ms","error":"Bad Request","statusCode":400}",
          "debug: Proxying chat session request to https://manager.test/api/agents/a1/chats/s1 for client c1, agent a1",
          "error: No response received from https://manager.test/api/agents/a1/chats/s1: timeout of 5ms",
        ],
        "without a reason": [
          "throws BadRequestException {"message":"Request setup failed: ","error":"Bad Request","statusCode":400}",
          "debug: Proxying chat session request to https://manager.test/api/agents/a1/chats/s1 for client c1, agent a1",
          "error: Error setting up request to https://manager.test/api/agents/a1/chats/s1: ",
        ],
      }
    `);
  });

  it('signs in like before', async () => {
    const tokens = { oidcIssuer: 'https://login.test', oidcClientId: 'id', oidcClientSecret: 'secret' };
    const withToken = await createManagerProxy(ClientAgentChatsProxyService, {
      authenticationType: AuthenticationType.OIDC,
      ...tokens,
    });

    request.mockClear();
    request.mockResolvedValue({ status: 200, data: {}, headers: {} });

    {
      const service = withToken;

      await service.get('c1', 'a1', 's1');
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
      const service = await createManagerProxy(ClientAgentChatsProxyService, workspace);

      refused.push(...(await recordOutcome(() => service.get('c1', 'a1', 's1'))));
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
