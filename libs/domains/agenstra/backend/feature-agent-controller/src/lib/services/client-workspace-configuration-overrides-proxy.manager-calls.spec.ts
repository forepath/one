import { AuthenticationType } from '@forepath/identity/backend';
import axios from 'axios';

import { createManagerProxy, recordAnswers, recordOutcome, recordRequests } from '../testing/agent-manager.testing';

import { ClientWorkspaceConfigurationOverridesProxyService } from './client-workspace-configuration-overrides-proxy.service';

jest.mock('axios');

const request = jest.mocked(axios.request);

/** How it talks to the agent manager of a workspace, recorded from the time when it had HTTP code of its own. */
describe('ClientWorkspaceConfigurationOverridesProxyService and the agent manager', () => {
  const before = process.env.REQUEST_TIMEOUT;

  beforeEach(() => delete process.env.REQUEST_TIMEOUT);

  afterEach(() => {
    if (before === undefined) delete process.env.REQUEST_TIMEOUT;
    else process.env.REQUEST_TIMEOUT = before;
  });

  it('sends the same requests', async () => {
    const service = await createManagerProxy(ClientWorkspaceConfigurationOverridesProxyService);

    expect(
      await recordRequests(request, {
        getConfigurationOverrides: () => service.getConfigurationOverrides('c1'),
        upsertConfigurationOverride: () =>
          service.upsertConfigurationOverride('c1', 'git/token', { value: 'v' } as never),
        deleteConfigurationOverride: () => service.deleteConfigurationOverride('c1', 'git/token'),
      }),
    ).toMatchInlineSnapshot(`
      {
        "deleteConfigurationOverride": "DELETE https://manager.test/api/configuration-overrides/git%2Ftoken, headers {"Authorization":"Bearer key","Content-Type":"application/json"}, tls true, answers 200 404 499",
        "getConfigurationOverrides": "GET https://manager.test/api/configuration-overrides, headers {"Authorization":"Bearer key","Content-Type":"application/json"}, tls true, answers 200 404 499",
        "upsertConfigurationOverride": "PUT https://manager.test/api/configuration-overrides/git%2Ftoken, data {"value":"v"}, headers {"Authorization":"Bearer key","Content-Type":"application/json"}, tls true, answers 200 404 499",
      }
    `);
  });

  it('uses REQUEST_TIMEOUT where it did before, and no encryption for plain addresses', async () => {
    const service = await createManagerProxy(ClientWorkspaceConfigurationOverridesProxyService, {
      endpoint: 'http://manager.test',
    });

    process.env.REQUEST_TIMEOUT = '1234';

    expect(
      await recordRequests(request, {
        call: () => service.upsertConfigurationOverride('c1', 'gitToken', { value: 'v' } as never),
      }),
    ).toMatchInlineSnapshot(`
      {
        "call": "PUT http://manager.test/api/configuration-overrides/gitToken, data {"value":"v"}, headers {"Authorization":"Bearer key","Content-Type":"application/json"}, tls undefined, answers 200 404 499",
      }
    `);
  });

  it('turns every answer into the same result', async () => {
    const service = await createManagerProxy(ClientWorkspaceConfigurationOverridesProxyService);

    expect(
      await recordAnswers(request, () =>
        service.upsertConfigurationOverride('c1', 'gitToken', { value: 'v' } as never),
      ),
    ).toMatchInlineSnapshot(`
      {
        "200": [
          "returns {"value":1}",
        ],
        "400": [
          "throws BadRequestException {"message":"m400","error":"Bad Request","statusCode":400}",
          "error: Configuration override request to https://manager.test/api/configuration-overrides/gitToken failed with status 400: m400",
        ],
        "400 of the isolation": [
          "throws BadRequestException {"message":"no runtime","error":"Bad Request","statusCode":400}",
          "error: Configuration override request to https://manager.test/api/configuration-overrides/gitToken failed with status 400: no runtime",
        ],
        "401": [
          "throws BadRequestException {"message":"m401","error":"Bad Request","statusCode":400}",
          "error: Configuration override request to https://manager.test/api/configuration-overrides/gitToken failed with status 401: m401",
        ],
        "404": [
          "throws NotFoundException {"message":"m404","error":"Not Found","statusCode":404}",
          "error: Configuration override request to https://manager.test/api/configuration-overrides/gitToken failed with status 404: m404",
        ],
        "409": [
          "throws BadRequestException {"message":"m409","error":"Bad Request","statusCode":400}",
          "error: Configuration override request to https://manager.test/api/configuration-overrides/gitToken failed with status 409: m409",
        ],
        "416": [
          "throws BadRequestException {"message":"m416","error":"Bad Request","statusCode":400}",
          "error: Configuration override request to https://manager.test/api/configuration-overrides/gitToken failed with status 416: m416",
        ],
        "422 without a message": [
          "throws BadRequestException {"message":"Request failed","error":"Bad Request","statusCode":400}",
          "error: Configuration override request to https://manager.test/api/configuration-overrides/gitToken failed with status 422: Request failed",
        ],
        "never sent": [
          "throws BadRequestException {"message":"Invalid URL","error":"Bad Request","statusCode":400}",
          "error: Configuration override proxy error for https://manager.test/api/configuration-overrides/gitToken: Invalid URL",
        ],
        "no connection": [
          "throws BadRequestException {"message":"ECONNREFUSED","error":"Bad Request","statusCode":400}",
          "error: Configuration override proxy error for https://manager.test/api/configuration-overrides/gitToken: ECONNREFUSED",
        ],
        "thrown 400": [
          "throws BadRequestException {"message":"m400","error":"Bad Request","statusCode":400}",
          "error: Configuration override proxy error for https://manager.test/api/configuration-overrides/gitToken: m400",
        ],
        "thrown 404": [
          "throws BadRequestException {"message":"m404","error":"Bad Request","statusCode":400}",
          "error: Configuration override proxy error for https://manager.test/api/configuration-overrides/gitToken: m404",
        ],
        "thrown 409": [
          "throws BadRequestException {"message":"m409","error":"Bad Request","statusCode":400}",
          "error: Configuration override proxy error for https://manager.test/api/configuration-overrides/gitToken: m409",
        ],
        "thrown 500": [
          "throws BadRequestException {"message":"m500","error":"Bad Request","statusCode":400}",
          "error: Configuration override proxy error for https://manager.test/api/configuration-overrides/gitToken: m500",
        ],
        "thrown 503 without a message": [
          "throws BadRequestException {"message":"Request failed with status code","error":"Bad Request","statusCode":400}",
          "error: Configuration override proxy error for https://manager.test/api/configuration-overrides/gitToken: Request failed with status code",
        ],
        "too slow": [
          "throws BadRequestException {"message":"timeout of 5ms","error":"Bad Request","statusCode":400}",
          "error: Configuration override proxy error for https://manager.test/api/configuration-overrides/gitToken: timeout of 5ms",
        ],
        "without a reason": [
          "throws BadRequestException {"message":"Request failed","error":"Bad Request","statusCode":400}",
          "error: Configuration override proxy error for https://manager.test/api/configuration-overrides/gitToken: Request failed",
        ],
      }
    `);
  });

  it('signs in like before', async () => {
    const tokens = { oidcIssuer: 'https://login.test', oidcClientId: 'id', oidcClientSecret: 'secret' };
    const withToken = await createManagerProxy(ClientWorkspaceConfigurationOverridesProxyService, {
      authenticationType: AuthenticationType.OIDC,
      ...tokens,
    });

    request.mockClear();
    request.mockResolvedValue({ status: 200, data: {}, headers: {} });

    {
      const service = withToken;

      await service.upsertConfigurationOverride('c1', 'gitToken', { value: 'v' } as never);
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
      const service = await createManagerProxy(ClientWorkspaceConfigurationOverridesProxyService, workspace);

      refused.push(
        ...(await recordOutcome(() => service.upsertConfigurationOverride('c1', 'gitToken', { value: 'v' } as never))),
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
