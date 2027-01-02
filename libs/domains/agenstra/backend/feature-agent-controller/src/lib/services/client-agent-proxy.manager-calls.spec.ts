import { AuthenticationType } from '@forepath/identity/backend';
import axios from 'axios';

import { createManagerProxy, recordAnswers, recordOutcome, recordRequests } from '../testing/agent-manager.testing';

import { ClientAgentProxyService } from './client-agent-proxy.service';

jest.mock('axios');

const request = jest.mocked(axios.request);
/** Stands for a list, for a promise, and for a function that ends something. */
const ANYTHING = Object.assign(() => undefined, { slice: () => [], catch: () => undefined });

/** How it talks to the agent manager of a workspace, recorded from the time when it had HTTP code of its own. */
describe('ClientAgentProxyService and the agent manager', () => {
  const before = process.env.REQUEST_TIMEOUT;

  beforeEach(() => delete process.env.REQUEST_TIMEOUT);

  afterEach(() => {
    if (before === undefined) delete process.env.REQUEST_TIMEOUT;
    else process.env.REQUEST_TIMEOUT = before;
  });

  it('sends the same requests', async () => {
    const service = await createManagerProxy(ClientAgentProxyService, {}, () => ANYTHING);

    expect(
      await recordRequests(request, {
        getClientAgents: () => service.getClientAgents('c1', 5, 10),
        getClientAgent: () => service.getClientAgent('c1', 'a1'),
        listClientAgentModels: () => service.listClientAgentModels('c1', 'a1'),
        replyClientAgentPermission: () => service.replyClientAgentPermission('c1', 'a1', 'p/1', { reply: 'once' }),
        replyClientAgentQuestion: () => service.replyClientAgentQuestion('c1', 'a1', 'q/1', { answers: ['yes'] }),
        createClientAgent: () => service.createClientAgent('c1', { name: 'n' } as never),
        updateClientAgent: () => service.updateClientAgent('c1', 'a1', { name: 'n' } as never),
        deleteClientAgent: () => service.deleteClientAgent('c1', 'a1'),
        startClientAgent: () => service.startClientAgent('c1', 'a1'),
        stopClientAgent: () => service.stopClientAgent('c1', 'a1'),
        restartClientAgent: () => service.restartClientAgent('c1', 'a1'),
        getClientEnvironmentProgress: () => service.getClientEnvironmentProgress('c1'),
        getClientAgentEgress: () => service.getClientAgentEgress('c1', 'a1'),
        listClientEgressEvents: () => service.listClientEgressEvents('c1', '7', 20),
      }),
    ).toMatchInlineSnapshot(`
      {
        "createClientAgent": "POST https://manager.test/api/agents, data {"name":"n"}, headers {"Authorization":"Bearer key","Content-Type":"application/json"}, timeout 600000, tls true, answers 200 404 499",
        "deleteClientAgent": "DELETE https://manager.test/api/agents/a1, headers {"Authorization":"Bearer key","Content-Type":"application/json"}, timeout 600000, tls true, answers 200 404 499",
        "getClientAgent": "GET https://manager.test/api/agents/a1, headers {"Authorization":"Bearer key","Content-Type":"application/json"}, timeout 600000, tls true, answers 200 404 499",
        "getClientAgentEgress": "GET https://manager.test/api/agents/a1/egress, headers {"Authorization":"Bearer key","Content-Type":"application/json"}, timeout 600000, tls true, answers 200 404 499",
        "getClientAgents": "GET https://manager.test/api/agents, headers {"Authorization":"Bearer key","Content-Type":"application/json"}, params {"limit":1000,"offset":0}, timeout 600000, tls true, answers 200 404 499",
        "getClientEnvironmentProgress": "GET https://manager.test/api/agents/progress, headers {"Authorization":"Bearer key","Content-Type":"application/json"}, timeout 600000, tls true, answers 200 404 499",
        "listClientAgentModels": "GET https://manager.test/api/agents/a1/models, headers {"Authorization":"Bearer key","Content-Type":"application/json"}, timeout 600000, tls true, answers 200 404 499",
        "listClientEgressEvents": "GET https://manager.test/api/egress/events, headers {"Authorization":"Bearer key","Content-Type":"application/json"}, params {"afterSeq":"7","limit":20}, timeout 60000, tls true, answers 200 404 499",
        "replyClientAgentPermission": "POST https://manager.test/api/agents/a1/permissions/p%2F1/reply, data {"reply":"once"}, headers {"Authorization":"Bearer key","Content-Type":"application/json"}, timeout 600000, tls true, answers 200 404 499",
        "replyClientAgentQuestion": "POST https://manager.test/api/agents/a1/questions/q%2F1/reply, data {"answers":["yes"]}, headers {"Authorization":"Bearer key","Content-Type":"application/json"}, timeout 600000, tls true, answers 200 404 499",
        "restartClientAgent": "POST https://manager.test/api/agents/a1/restart, headers {"Authorization":"Bearer key","Content-Type":"application/json"}, timeout 600000, tls true, answers 200 404 499",
        "startClientAgent": "POST https://manager.test/api/agents/a1/start, headers {"Authorization":"Bearer key","Content-Type":"application/json"}, timeout 600000, tls true, answers 200 404 499",
        "stopClientAgent": "POST https://manager.test/api/agents/a1/stop, headers {"Authorization":"Bearer key","Content-Type":"application/json"}, timeout 600000, tls true, answers 200 404 499",
        "updateClientAgent": "POST https://manager.test/api/agents/a1, data {"name":"n"}, headers {"Authorization":"Bearer key","Content-Type":"application/json"}, timeout 600000, tls true, answers 200 404 499",
      }
    `);
  });

  it('uses REQUEST_TIMEOUT where it did before, and no encryption for plain addresses', async () => {
    const service = await createManagerProxy(
      ClientAgentProxyService,
      { endpoint: 'http://manager.test' },
      async () => undefined,
    );

    process.env.REQUEST_TIMEOUT = '1234';

    expect(await recordRequests(request, { call: () => service.startClientAgent('c1', 'a1') })).toMatchInlineSnapshot(`
      {
        "call": "POST http://manager.test/api/agents/a1/start, headers {"Authorization":"Bearer key","Content-Type":"application/json"}, timeout 1234, tls undefined, answers 200 404 499",
      }
    `);
  });

  it('turns every answer into the same result', async () => {
    const service = await createManagerProxy(ClientAgentProxyService, {}, async () => undefined);

    expect(await recordAnswers(request, () => service.startClientAgent('c1', 'a1'))).toMatchInlineSnapshot(`
      {
        "200": [
          "returns {"value":1}",
          "debug: Proxying request to https://manager.test/api/agents/a1/start for client c1",
        ],
        "400": [
          "throws BadRequestException {"message":"m400","error":"Bad Request","statusCode":400}",
          "debug: Proxying request to https://manager.test/api/agents/a1/start for client c1",
          "error: Request to https://manager.test/api/agents/a1/start failed with status 400: m400",
        ],
        "400 of the isolation": [
          "throws BadRequestException {"statusCode":400,"error":"Bad Request","message":"no runtime","code":"E_ISOLATION_RUNTIME_FAILED"}",
          "debug: Proxying request to https://manager.test/api/agents/a1/start for client c1",
          "error: Request to https://manager.test/api/agents/a1/start failed with status 400: no runtime",
        ],
        "401": [
          "throws BadRequestException {"message":"Request failed: m401","error":"Bad Request","statusCode":400}",
          "debug: Proxying request to https://manager.test/api/agents/a1/start for client c1",
          "error: Request to https://manager.test/api/agents/a1/start failed with status 401: m401",
        ],
        "404": [
          "throws NotFoundException {"message":"m404","error":"Not Found","statusCode":404}",
          "debug: Proxying request to https://manager.test/api/agents/a1/start for client c1",
          "error: Request to https://manager.test/api/agents/a1/start failed with status 404: m404",
        ],
        "409": [
          "throws ConflictException {"message":"m409","error":"Conflict","statusCode":409}",
          "debug: Proxying request to https://manager.test/api/agents/a1/start for client c1",
          "error: Request to https://manager.test/api/agents/a1/start failed with status 409: m409",
        ],
        "416": [
          "throws BadRequestException {"message":"Request failed: m416","error":"Bad Request","statusCode":400}",
          "debug: Proxying request to https://manager.test/api/agents/a1/start for client c1",
          "error: Request to https://manager.test/api/agents/a1/start failed with status 416: m416",
        ],
        "422 without a message": [
          "throws BadRequestException {"message":"Request failed: Request failed","error":"Bad Request","statusCode":400}",
          "debug: Proxying request to https://manager.test/api/agents/a1/start for client c1",
          "error: Request to https://manager.test/api/agents/a1/start failed with status 422: Request failed",
        ],
        "never sent": [
          "throws BadRequestException {"message":"Request setup failed: Invalid URL","error":"Bad Request","statusCode":400}",
          "debug: Proxying request to https://manager.test/api/agents/a1/start for client c1",
          "error: Error setting up request to https://manager.test/api/agents/a1/start: Invalid URL",
        ],
        "no connection": [
          "throws BadRequestException {"message":"Failed to connect to client endpoint: ECONNREFUSED","error":"Bad Request","statusCode":400}",
          "debug: Proxying request to https://manager.test/api/agents/a1/start for client c1",
          "error: No response received from https://manager.test/api/agents/a1/start: ECONNREFUSED",
        ],
        "thrown 400": [
          "throws BadRequestException {"message":"m400","error":"Bad Request","statusCode":400}",
          "debug: Proxying request to https://manager.test/api/agents/a1/start for client c1",
          "error: Request to https://manager.test/api/agents/a1/start failed (HTTP 400): m400",
        ],
        "thrown 404": [
          "throws NotFoundException {"message":"m404","error":"Not Found","statusCode":404}",
          "debug: Proxying request to https://manager.test/api/agents/a1/start for client c1",
          "error: Request to https://manager.test/api/agents/a1/start failed (HTTP 404): m404",
        ],
        "thrown 409": [
          "throws BadRequestException {"message":"Request failed: m409","error":"Bad Request","statusCode":400}",
          "debug: Proxying request to https://manager.test/api/agents/a1/start for client c1",
          "error: Request to https://manager.test/api/agents/a1/start failed (HTTP 409): m409",
        ],
        "thrown 500": [
          "throws BadRequestException {"message":"Request failed: m500","error":"Bad Request","statusCode":400}",
          "debug: Proxying request to https://manager.test/api/agents/a1/start for client c1",
          "error: Request to https://manager.test/api/agents/a1/start failed (HTTP 500): m500",
        ],
        "thrown 503 without a message": [
          "throws BadRequestException {"message":"Request failed: Request failed with status code","error":"Bad Request","statusCode":400}",
          "debug: Proxying request to https://manager.test/api/agents/a1/start for client c1",
          "error: Request to https://manager.test/api/agents/a1/start failed (HTTP 503): Request failed with status code",
        ],
        "too slow": [
          "throws BadRequestException {"message":"Request timed out after 10 minutes. The operation may still be processing on the remote server.","error":"Bad Request","statusCode":400}",
          "debug: Proxying request to https://manager.test/api/agents/a1/start for client c1",
          "error: Request to https://manager.test/api/agents/a1/start timed out after 10 minutes for client c1",
        ],
        "without a reason": [
          "throws BadRequestException {"message":"Request setup failed: ","error":"Bad Request","statusCode":400}",
          "debug: Proxying request to https://manager.test/api/agents/a1/start for client c1",
          "error: Error setting up request to https://manager.test/api/agents/a1/start: ",
        ],
      }
    `);
  });

  it('signs in like before', async () => {
    const tokens = { oidcIssuer: 'https://login.test', oidcClientId: 'id', oidcClientSecret: 'secret' };
    const withToken = await createManagerProxy(
      ClientAgentProxyService,
      { authenticationType: AuthenticationType.OIDC, ...tokens },
      async () => undefined,
    );

    request.mockClear();
    request.mockResolvedValue({ status: 200, data: {}, headers: {} });

    {
      const service = withToken;

      await service.startClientAgent('c1', 'a1');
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
      const service = await createManagerProxy(ClientAgentProxyService, workspace, async () => undefined);

      refused.push(...(await recordOutcome(() => service.startClientAgent('c1', 'a1'))));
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
