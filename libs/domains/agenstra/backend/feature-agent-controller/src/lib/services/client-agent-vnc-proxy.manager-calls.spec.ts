import { AuthenticationType } from '@forepath/identity/backend';
import axios from 'axios';

import { createManagerProxy, recordAnswers, recordOutcome, recordRequests } from '../testing/agent-manager.testing';

import { ClientAgentVncProxyService } from './client-agent-vnc-proxy.service';

jest.mock('axios');

const request = jest.mocked(axios.request);

/** How it talks to the agent manager of a workspace, recorded from the time when it had HTTP code of its own. */
describe('ClientAgentVncProxyService and the agent manager', () => {
  const before = process.env.REQUEST_TIMEOUT;

  beforeEach(() => delete process.env.REQUEST_TIMEOUT);

  afterEach(() => {
    if (before === undefined) delete process.env.REQUEST_TIMEOUT;
    else process.env.REQUEST_TIMEOUT = before;
  });

  it('sends the same requests', async () => {
    const service = await createManagerProxy(ClientAgentVncProxyService, {}, async () => ({
      ticket: 't',
      expiresIn: 1,
    }));

    expect(
      await recordRequests(request, {
        createSession: () => service.createSession('c1', 'a1', { subject: 'u1', isApiKeyAuth: false }),
      }),
    ).toMatchInlineSnapshot(`
      {
        "createSession": "POST https://manager.test/api/agents/a1/vnc/sessions, headers {"Authorization":"Bearer key","Content-Type":"application/json"}, timeout 30000, tls true, answers 200 404 499",
      }
    `);
  });

  it('uses REQUEST_TIMEOUT where it did before, and no encryption for plain addresses', async () => {
    const service = await createManagerProxy(
      ClientAgentVncProxyService,
      { endpoint: 'http://manager.test' },
      async () => ({ ticket: 't', expiresIn: 1 }),
    );

    process.env.REQUEST_TIMEOUT = '1234';

    expect(
      await recordRequests(request, {
        call: () => service.createSession('c1', 'a1', { subject: 'u1', isApiKeyAuth: false }),
      }),
    ).toMatchInlineSnapshot(`
      {
        "call": "POST http://manager.test/api/agents/a1/vnc/sessions, headers {"Authorization":"Bearer key","Content-Type":"application/json"}, timeout 30000, tls undefined, answers 200 404 499",
      }
    `);
  });

  it('turns every answer into the same result', async () => {
    const service = await createManagerProxy(ClientAgentVncProxyService, {}, async () => ({
      ticket: 't',
      expiresIn: 1,
    }));

    expect(
      await recordAnswers(request, () => service.createSession('c1', 'a1', { subject: 'u1', isApiKeyAuth: false })),
    ).toMatchInlineSnapshot(`
      {
        "200": [
          "returns {"ticket":"t","expiresIn":1}",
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
          "throws BadRequestException {"message":"m409","error":"Bad Request","statusCode":400}",
        ],
        "416": [
          "throws BadRequestException {"message":"m416","error":"Bad Request","statusCode":400}",
        ],
        "422 without a message": [
          "throws BadRequestException {"message":"Request failed","error":"Bad Request","statusCode":400}",
        ],
        "never sent": [
          "throws BadRequestException {"message":"Failed to create VNC session","error":"Bad Request","statusCode":400}",
          "error: Failed to mint manager VNC ticket for c1/a1: Invalid URL",
        ],
        "no connection": [
          "throws BadRequestException {"message":"Failed to create VNC session","error":"Bad Request","statusCode":400}",
          "error: Failed to mint manager VNC ticket for c1/a1: ECONNREFUSED",
        ],
        "thrown 400": [
          "throws BadRequestException {"message":"Failed to create VNC session","error":"Bad Request","statusCode":400}",
          "error: Failed to mint manager VNC ticket for c1/a1: m400",
        ],
        "thrown 404": [
          "throws BadRequestException {"message":"Failed to create VNC session","error":"Bad Request","statusCode":400}",
          "error: Failed to mint manager VNC ticket for c1/a1: m404",
        ],
        "thrown 409": [
          "throws BadRequestException {"message":"Failed to create VNC session","error":"Bad Request","statusCode":400}",
          "error: Failed to mint manager VNC ticket for c1/a1: m409",
        ],
        "thrown 500": [
          "throws BadRequestException {"message":"Failed to create VNC session","error":"Bad Request","statusCode":400}",
          "error: Failed to mint manager VNC ticket for c1/a1: m500",
        ],
        "thrown 503 without a message": [
          "throws BadRequestException {"message":"Failed to create VNC session","error":"Bad Request","statusCode":400}",
          "error: Failed to mint manager VNC ticket for c1/a1: Request failed with status code",
        ],
        "too slow": [
          "throws BadRequestException {"message":"Failed to create VNC session","error":"Bad Request","statusCode":400}",
          "error: Failed to mint manager VNC ticket for c1/a1: timeout of 5ms",
        ],
        "without a reason": [
          "throws BadRequestException {"message":"Failed to create VNC session","error":"Bad Request","statusCode":400}",
          "error: Failed to mint manager VNC ticket for c1/a1: Request failed",
        ],
      }
    `);
  });

  it('signs in like before', async () => {
    const tokens = { oidcIssuer: 'https://login.test', oidcClientId: 'id', oidcClientSecret: 'secret' };
    const withToken = await createManagerProxy(
      ClientAgentVncProxyService,
      { authenticationType: AuthenticationType.OIDC, ...tokens },
      async () => ({ ticket: 't', expiresIn: 1 }),
    );

    request.mockClear();
    request.mockResolvedValue({ status: 200, data: {}, headers: {} });

    {
      const service = withToken;

      await service.createSession('c1', 'a1', { subject: 'u1', isApiKeyAuth: false });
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
      const service = await createManagerProxy(ClientAgentVncProxyService, workspace, async () => ({
        ticket: 't',
        expiresIn: 1,
      }));

      refused.push(
        ...(await recordOutcome(() => service.createSession('c1', 'a1', { subject: 'u1', isApiKeyAuth: false }))),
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
