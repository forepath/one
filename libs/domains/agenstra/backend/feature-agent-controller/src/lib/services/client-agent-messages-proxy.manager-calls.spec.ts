import { AuthenticationType } from '@forepath/identity/backend';
import axios from 'axios';

import { createManagerProxy, recordAnswers, recordOutcome, recordRequests } from '../testing/agent-manager.testing';

import { ClientAgentMessagesProxyService } from './client-agent-messages-proxy.service';

jest.mock('axios');

const request = jest.mocked(axios.request);

/** How it talks to the agent manager of a workspace, recorded from the time when it had HTTP code of its own. */
describe('ClientAgentMessagesProxyService and the agent manager', () => {
  const before = process.env.REQUEST_TIMEOUT;

  beforeEach(() => delete process.env.REQUEST_TIMEOUT);

  afterEach(() => {
    if (before === undefined) delete process.env.REQUEST_TIMEOUT;
    else process.env.REQUEST_TIMEOUT = before;
  });

  it('sends the same requests', async () => {
    const service = await createManagerProxy(ClientAgentMessagesProxyService);

    expect(
      await recordRequests(request, {
        getLatestAgentMessage: () => service.getLatestAgentMessage('c1', 'a1'),
        'getLatestAgentMessage of a chat': () => service.getLatestAgentMessage('c1', 'a1', 's1'),
      }),
    ).toMatchInlineSnapshot(`
      {
        "getLatestAgentMessage": "GET https://manager.test/api/agents/a1/messages/latest-agent, headers {"Authorization":"Bearer key","Content-Type":"application/json"}, timeout 60000, tls true, answers 200 404 499",
        "getLatestAgentMessage of a chat": "GET https://manager.test/api/agents/a1/messages/latest-agent, headers {"Authorization":"Bearer key","Content-Type":"application/json"}, params {"chatSessionId":"s1"}, timeout 60000, tls true, answers 200 404 499",
      }
    `);
  });

  it('uses REQUEST_TIMEOUT where it did before, and no encryption for plain addresses', async () => {
    const service = await createManagerProxy(ClientAgentMessagesProxyService, { endpoint: 'http://manager.test' });

    process.env.REQUEST_TIMEOUT = '1234';

    expect(await recordRequests(request, { call: () => service.getLatestAgentMessage('c1', 'a1') }))
      .toMatchInlineSnapshot(`
      {
        "call": "GET http://manager.test/api/agents/a1/messages/latest-agent, headers {"Authorization":"Bearer key","Content-Type":"application/json"}, timeout 1234, tls undefined, answers 200 404 499",
      }
    `);
  });

  it('turns every answer into the same result', async () => {
    const service = await createManagerProxy(ClientAgentMessagesProxyService);

    expect(await recordAnswers(request, () => service.getLatestAgentMessage('c1', 'a1'))).toMatchInlineSnapshot(`
      {
        "200": [
          "returns {"value":1}",
        ],
        "400": [
          "throws BadRequestException {"message":"m400","error":"Bad Request","statusCode":400}",
        ],
        "400 of the isolation": [
          "throws BadRequestException {"message":"no runtime","error":"Bad Request","statusCode":400}",
        ],
        "401": [
          "throws BadRequestException {"message":"m401","error":"Bad Request","statusCode":400}",
        ],
        "404": [
          "returns null",
        ],
        "409": [
          "throws BadRequestException {"message":"m409","error":"Bad Request","statusCode":400}",
        ],
        "416": [
          "throws BadRequestException {"message":"m416","error":"Bad Request","statusCode":400}",
        ],
        "422 without a message": [
          "throws BadRequestException {"message":"Request failed","error":"Bad Request","statusCode":400}",
        ],
        "never sent": [
          "returns null",
          "debug: Latest agent message request failed for client c1, agent a1: Invalid URL",
        ],
        "no connection": [
          "returns null",
          "debug: Latest agent message request failed for client c1, agent a1: ECONNREFUSED",
        ],
        "thrown 400": [
          "returns null",
          "debug: Latest agent message request failed for client c1, agent a1: Request failed with status code",
        ],
        "thrown 404": [
          "returns null",
        ],
        "thrown 409": [
          "returns null",
          "debug: Latest agent message request failed for client c1, agent a1: Request failed with status code",
        ],
        "thrown 500": [
          "returns null",
          "debug: Latest agent message request failed for client c1, agent a1: Request failed with status code",
        ],
        "thrown 503 without a message": [
          "returns null",
          "debug: Latest agent message request failed for client c1, agent a1: Request failed with status code",
        ],
        "too slow": [
          "returns null",
          "debug: Latest agent message request failed for client c1, agent a1: timeout of 5ms",
        ],
        "without a reason": [
          "returns null",
          "debug: Latest agent message request failed for client c1, agent a1: ",
        ],
      }
    `);
  });

  it('signs in like before', async () => {
    const tokens = { oidcIssuer: 'https://login.test', oidcClientId: 'id', oidcClientSecret: 'secret' };
    const withToken = await createManagerProxy(ClientAgentMessagesProxyService, {
      authenticationType: AuthenticationType.OIDC,
      ...tokens,
    });

    request.mockClear();
    request.mockResolvedValue({ status: 200, data: {}, headers: {} });

    {
      const service = withToken;

      await service.getLatestAgentMessage('c1', 'a1');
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
      const service = await createManagerProxy(ClientAgentMessagesProxyService, workspace);

      refused.push(...(await recordOutcome(() => service.getLatestAgentMessage('c1', 'a1'))));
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
