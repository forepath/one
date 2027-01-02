import { AuthenticationType } from '@forepath/identity/backend';
import axios from 'axios';

import { createManagerProxy, recordAnswers, recordOutcome, recordRequests } from '../testing/agent-manager.testing';

import { ClientAgentEnvironmentVariablesProxyService } from './client-agent-environment-variables-proxy.service';

jest.mock('axios');

const request = jest.mocked(axios.request);

/** How it talks to the agent manager of a workspace, recorded from the time when it had HTTP code of its own. */
describe('ClientAgentEnvironmentVariablesProxyService and the agent manager', () => {
  const before = process.env.REQUEST_TIMEOUT;

  beforeEach(() => delete process.env.REQUEST_TIMEOUT);

  afterEach(() => {
    if (before === undefined) delete process.env.REQUEST_TIMEOUT;
    else process.env.REQUEST_TIMEOUT = before;
  });

  it('sends the same requests', async () => {
    const service = await createManagerProxy(ClientAgentEnvironmentVariablesProxyService);

    expect(
      await recordRequests(request, {
        getEnvironmentVariables: () => service.getEnvironmentVariables('c1', 'a1'),
        countEnvironmentVariables: () => service.countEnvironmentVariables('c1', 'a1'),
        createEnvironmentVariable: () =>
          service.createEnvironmentVariable('c1', 'a1', { variable: 'A', content: 'b' } as never),
        updateEnvironmentVariable: () => service.updateEnvironmentVariable('c1', 'a1', 'v1', { content: 'c' } as never),
        deleteEnvironmentVariable: () => service.deleteEnvironmentVariable('c1', 'a1', 'v1'),
        deleteAllEnvironmentVariables: () => service.deleteAllEnvironmentVariables('c1', 'a1'),
      }),
    ).toMatchInlineSnapshot(`
      {
        "countEnvironmentVariables": "GET https://manager.test/api/agents/a1/environment/count, headers {"Authorization":"Bearer key","Content-Type":"application/json"}, tls true, answers 200 404 499",
        "createEnvironmentVariable": "POST https://manager.test/api/agents/a1/environment, data {"variable":"A","content":"b"}, headers {"Authorization":"Bearer key","Content-Type":"application/json"}, tls true, answers 200 404 499",
        "deleteAllEnvironmentVariables": "DELETE https://manager.test/api/agents/a1/environment, headers {"Authorization":"Bearer key","Content-Type":"application/json"}, tls true, answers 200 404 499",
        "deleteEnvironmentVariable": "DELETE https://manager.test/api/agents/a1/environment/v1, headers {"Authorization":"Bearer key","Content-Type":"application/json"}, tls true, answers 200 404 499",
        "getEnvironmentVariables": "GET https://manager.test/api/agents/a1/environment, headers {"Authorization":"Bearer key","Content-Type":"application/json"}, params {"limit":50,"offset":0}, tls true, answers 200 404 499",
        "updateEnvironmentVariable": "PUT https://manager.test/api/agents/a1/environment/v1, data {"content":"c"}, headers {"Authorization":"Bearer key","Content-Type":"application/json"}, tls true, answers 200 404 499",
      }
    `);
  });

  it('uses REQUEST_TIMEOUT where it did before, and no encryption for plain addresses', async () => {
    const service = await createManagerProxy(ClientAgentEnvironmentVariablesProxyService, {
      endpoint: 'http://manager.test',
    });

    process.env.REQUEST_TIMEOUT = '1234';

    expect(await recordRequests(request, { call: () => service.countEnvironmentVariables('c1', 'a1') }))
      .toMatchInlineSnapshot(`
      {
        "call": "GET http://manager.test/api/agents/a1/environment/count, headers {"Authorization":"Bearer key","Content-Type":"application/json"}, tls undefined, answers 200 404 499",
      }
    `);
  });

  it('turns every answer into the same result', async () => {
    const service = await createManagerProxy(ClientAgentEnvironmentVariablesProxyService);

    expect(await recordAnswers(request, () => service.countEnvironmentVariables('c1', 'a1'))).toMatchInlineSnapshot(`
      {
        "200": [
          "returns {"value":1}",
          "debug: Proxying environment variable request to https://manager.test/api/agents/a1/environment/count for client c1, agent a1",
        ],
        "400": [
          "throws BadRequestException {"message":"m400","error":"Bad Request","statusCode":400}",
          "debug: Proxying environment variable request to https://manager.test/api/agents/a1/environment/count for client c1, agent a1",
          "error: Request to https://manager.test/api/agents/a1/environment/count failed with status 400: m400",
        ],
        "400 of the isolation": [
          "throws BadRequestException {"message":"no runtime","error":"Bad Request","statusCode":400}",
          "debug: Proxying environment variable request to https://manager.test/api/agents/a1/environment/count for client c1, agent a1",
          "error: Request to https://manager.test/api/agents/a1/environment/count failed with status 400: no runtime",
        ],
        "401": [
          "throws BadRequestException {"message":"Request failed: m401","error":"Bad Request","statusCode":400}",
          "debug: Proxying environment variable request to https://manager.test/api/agents/a1/environment/count for client c1, agent a1",
          "error: Request to https://manager.test/api/agents/a1/environment/count failed with status 401: m401",
        ],
        "404": [
          "throws NotFoundException {"message":"m404","error":"Not Found","statusCode":404}",
          "debug: Proxying environment variable request to https://manager.test/api/agents/a1/environment/count for client c1, agent a1",
          "error: Request to https://manager.test/api/agents/a1/environment/count failed with status 404: m404",
        ],
        "409": [
          "throws BadRequestException {"message":"Request failed: m409","error":"Bad Request","statusCode":400}",
          "debug: Proxying environment variable request to https://manager.test/api/agents/a1/environment/count for client c1, agent a1",
          "error: Request to https://manager.test/api/agents/a1/environment/count failed with status 409: m409",
        ],
        "416": [
          "throws BadRequestException {"message":"Request failed: m416","error":"Bad Request","statusCode":400}",
          "debug: Proxying environment variable request to https://manager.test/api/agents/a1/environment/count for client c1, agent a1",
          "error: Request to https://manager.test/api/agents/a1/environment/count failed with status 416: m416",
        ],
        "422 without a message": [
          "throws BadRequestException {"message":"Request failed: Request failed","error":"Bad Request","statusCode":400}",
          "debug: Proxying environment variable request to https://manager.test/api/agents/a1/environment/count for client c1, agent a1",
          "error: Request to https://manager.test/api/agents/a1/environment/count failed with status 422: Request failed",
        ],
        "never sent": [
          "throws BadRequestException {"message":"Request setup failed: Invalid URL","error":"Bad Request","statusCode":400}",
          "debug: Proxying environment variable request to https://manager.test/api/agents/a1/environment/count for client c1, agent a1",
          "error: Error setting up request to https://manager.test/api/agents/a1/environment/count: Invalid URL",
        ],
        "no connection": [
          "throws BadRequestException {"message":"Failed to connect to client endpoint: ECONNREFUSED","error":"Bad Request","statusCode":400}",
          "debug: Proxying environment variable request to https://manager.test/api/agents/a1/environment/count for client c1, agent a1",
          "error: No response received from https://manager.test/api/agents/a1/environment/count: ECONNREFUSED",
        ],
        "thrown 400": [
          "throws BadRequestException {"message":"m400","error":"Bad Request","statusCode":400}",
          "debug: Proxying environment variable request to https://manager.test/api/agents/a1/environment/count for client c1, agent a1",
          "error: Request to https://manager.test/api/agents/a1/environment/count failed (HTTP 400): m400",
        ],
        "thrown 404": [
          "throws NotFoundException {"message":"m404","error":"Not Found","statusCode":404}",
          "debug: Proxying environment variable request to https://manager.test/api/agents/a1/environment/count for client c1, agent a1",
          "error: Request to https://manager.test/api/agents/a1/environment/count failed (HTTP 404): m404",
        ],
        "thrown 409": [
          "throws BadRequestException {"message":"Request failed: m409","error":"Bad Request","statusCode":400}",
          "debug: Proxying environment variable request to https://manager.test/api/agents/a1/environment/count for client c1, agent a1",
          "error: Request to https://manager.test/api/agents/a1/environment/count failed (HTTP 409): m409",
        ],
        "thrown 500": [
          "throws BadRequestException {"message":"Request failed: m500","error":"Bad Request","statusCode":400}",
          "debug: Proxying environment variable request to https://manager.test/api/agents/a1/environment/count for client c1, agent a1",
          "error: Request to https://manager.test/api/agents/a1/environment/count failed (HTTP 500): m500",
        ],
        "thrown 503 without a message": [
          "throws BadRequestException {"message":"Request failed: Request failed with status code","error":"Bad Request","statusCode":400}",
          "debug: Proxying environment variable request to https://manager.test/api/agents/a1/environment/count for client c1, agent a1",
          "error: Request to https://manager.test/api/agents/a1/environment/count failed (HTTP 503): Request failed with status code",
        ],
        "too slow": [
          "throws BadRequestException {"message":"Failed to connect to client endpoint: timeout of 5ms","error":"Bad Request","statusCode":400}",
          "debug: Proxying environment variable request to https://manager.test/api/agents/a1/environment/count for client c1, agent a1",
          "error: No response received from https://manager.test/api/agents/a1/environment/count: timeout of 5ms",
        ],
        "without a reason": [
          "throws BadRequestException {"message":"Request setup failed: ","error":"Bad Request","statusCode":400}",
          "debug: Proxying environment variable request to https://manager.test/api/agents/a1/environment/count for client c1, agent a1",
          "error: Error setting up request to https://manager.test/api/agents/a1/environment/count: ",
        ],
      }
    `);
  });

  it('signs in like before', async () => {
    const tokens = { oidcIssuer: 'https://login.test', oidcClientId: 'id', oidcClientSecret: 'secret' };
    const withToken = await createManagerProxy(ClientAgentEnvironmentVariablesProxyService, {
      authenticationType: AuthenticationType.OIDC,
      ...tokens,
    });

    request.mockClear();
    request.mockResolvedValue({ status: 200, data: {}, headers: {} });

    {
      const service = withToken;

      await service.countEnvironmentVariables('c1', 'a1');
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
      const service = await createManagerProxy(ClientAgentEnvironmentVariablesProxyService, workspace);

      refused.push(...(await recordOutcome(() => service.countEnvironmentVariables('c1', 'a1'))));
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
