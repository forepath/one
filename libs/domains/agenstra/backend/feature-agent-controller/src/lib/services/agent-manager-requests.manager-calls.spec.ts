import { AuthenticationType } from '@forepath/identity/backend';
import axios from 'axios';

import { createManagerProxy, recordAnswers, recordOutcome, recordRequests } from '../testing/agent-manager.testing';

import { AgentManagerRequestsService } from './agent-manager-requests.service';

jest.mock('axios');

const request = jest.mocked(axios.request);

/** How it talks to the agent manager of a workspace, recorded from the time when it had HTTP code of its own. */
describe('AgentManagerRequestsService and the agent manager', () => {
  const before = process.env.REQUEST_TIMEOUT;

  beforeEach(() => delete process.env.REQUEST_TIMEOUT);

  afterEach(() => {
    if (before === undefined) delete process.env.REQUEST_TIMEOUT;
    else process.env.REQUEST_TIMEOUT = before;
  });

  it('sends the same requests', async () => {
    const service = await createManagerProxy(AgentManagerRequestsService);

    expect(
      await recordRequests(request, {
        'requestForAgent without a body': () =>
          service.requestForAgent('c1', 'a1', { method: 'GET', path: 'assistant', label: 'Assistant' } as never),
        requestForAgent: () =>
          service.requestForAgent('c1', 'a1', {
            method: 'PUT',
            path: 'assistant',
            data: { a: 1 },
            label: 'Assistant',
          } as never),
      }),
    ).toMatchInlineSnapshot(`
      {
        "requestForAgent": "PUT https://manager.test/api/agents/a1/assistant, data {"a":1}, headers {"Authorization":"Bearer key","Content-Type":"application/json"}, tls true, answers 200 404 499",
        "requestForAgent without a body": "GET https://manager.test/api/agents/a1/assistant, headers {"Authorization":"Bearer key","Content-Type":"application/json"}, tls true, answers 200 404 499",
      }
    `);
  });

  it('uses REQUEST_TIMEOUT where it did before, and no encryption for plain addresses', async () => {
    const service = await createManagerProxy(AgentManagerRequestsService, { endpoint: 'http://manager.test' });

    process.env.REQUEST_TIMEOUT = '1234';

    expect(
      await recordRequests(request, {
        call: () =>
          service.requestForAgent('c1', 'a1', { method: 'GET', path: 'assistant', label: 'Assistant' } as never),
      }),
    ).toMatchInlineSnapshot(`
      {
        "call": "GET http://manager.test/api/agents/a1/assistant, headers {"Authorization":"Bearer key","Content-Type":"application/json"}, tls undefined, answers 200 404 499",
      }
    `);
  });

  it('turns every answer into the same result', async () => {
    const service = await createManagerProxy(AgentManagerRequestsService);

    expect(
      await recordAnswers(request, () =>
        service.requestForAgent('c1', 'a1', { method: 'GET', path: 'assistant', label: 'Assistant' } as never),
      ),
    ).toMatchInlineSnapshot(`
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
          "throws NotFoundException {"message":"m404","error":"Not Found","statusCode":404}",
        ],
        "409": [
          "throws ConflictException {"message":"m409","error":"Conflict","statusCode":409}",
        ],
        "416": [
          "throws BadRequestException {"message":"m416","error":"Bad Request","statusCode":400}",
        ],
        "422 without a message": [
          "throws BadRequestException {"message":"Request failed","error":"Bad Request","statusCode":400}",
        ],
        "never sent": [
          "throws BadRequestException {"message":"Invalid URL","error":"Bad Request","statusCode":400}",
          "error: Assistant failed for agent a1: Invalid URL",
        ],
        "no connection": [
          "throws BadRequestException {"message":"ECONNREFUSED","error":"Bad Request","statusCode":400}",
          "error: Assistant failed for agent a1: ECONNREFUSED",
        ],
        "thrown 400": [
          "throws BadRequestException {"message":"Request failed with status code","error":"Bad Request","statusCode":400}",
          "error: Assistant failed for agent a1: Request failed with status code",
        ],
        "thrown 404": [
          "throws BadRequestException {"message":"Request failed with status code","error":"Bad Request","statusCode":400}",
          "error: Assistant failed for agent a1: Request failed with status code",
        ],
        "thrown 409": [
          "throws BadRequestException {"message":"Request failed with status code","error":"Bad Request","statusCode":400}",
          "error: Assistant failed for agent a1: Request failed with status code",
        ],
        "thrown 500": [
          "throws BadRequestException {"message":"Request failed with status code","error":"Bad Request","statusCode":400}",
          "error: Assistant failed for agent a1: Request failed with status code",
        ],
        "thrown 503 without a message": [
          "throws BadRequestException {"message":"Request failed with status code","error":"Bad Request","statusCode":400}",
          "error: Assistant failed for agent a1: Request failed with status code",
        ],
        "too slow": [
          "throws BadRequestException {"message":"timeout of 5ms","error":"Bad Request","statusCode":400}",
          "error: Assistant failed for agent a1: timeout of 5ms",
        ],
        "without a reason": [
          "throws BadRequestException {"message":"Assistant request failed","error":"Bad Request","statusCode":400}",
          "error: Assistant failed for agent a1: Assistant request failed",
        ],
      }
    `);
  });

  it('signs in like before', async () => {
    const tokens = { oidcIssuer: 'https://login.test', oidcClientId: 'id', oidcClientSecret: 'secret' };
    const withToken = await createManagerProxy(AgentManagerRequestsService, {
      authenticationType: AuthenticationType.OIDC,
      ...tokens,
    });

    request.mockClear();
    request.mockResolvedValue({ status: 200, data: {}, headers: {} });

    {
      const service = withToken;

      await service.requestForAgent('c1', 'a1', { method: 'GET', path: 'assistant', label: 'Assistant' } as never);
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
      const service = await createManagerProxy(AgentManagerRequestsService, workspace);

      refused.push(
        ...(await recordOutcome(() =>
          service.requestForAgent('c1', 'a1', { method: 'GET', path: 'assistant', label: 'Assistant' } as never),
        )),
      );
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
