import { AuthenticationType } from '@forepath/identity/backend';
import axios from 'axios';

import { createManagerProxy, recordAnswers, recordOutcome, recordRequests } from '../testing/agent-manager.testing';

import { ClientAgentVcsProxyService } from './client-agent-vcs-proxy.service';

jest.mock('axios');

const request = jest.mocked(axios.request);

/** How it talks to the agent manager of a workspace, recorded from the time when it had HTTP code of its own. */
describe('ClientAgentVcsProxyService and the agent manager', () => {
  const before = process.env.REQUEST_TIMEOUT;

  beforeEach(() => delete process.env.REQUEST_TIMEOUT);

  afterEach(() => {
    if (before === undefined) delete process.env.REQUEST_TIMEOUT;
    else process.env.REQUEST_TIMEOUT = before;
  });

  it('sends the same requests', async () => {
    const service = await createManagerProxy(ClientAgentVcsProxyService, {}, async () => undefined);

    expect(
      await recordRequests(request, {
        getStatus: () => service.getStatus('c1', 'a1'),
        getBranches: () => service.getBranches('c1', 'a1'),
        getFileDiff: () => service.getFileDiff('c1', 'a1', 'a b.ts'),
        stageFiles: () => service.stageFiles('c1', 'a1', { files: ['a'] }),
        unstageFiles: () => service.unstageFiles('c1', 'a1', { files: ['a'] }),
        commit: () => service.commit('c1', 'a1', { message: 'm' }),
        push: () => service.push('c1', 'a1'),
        pull: () => service.pull('c1', 'a1'),
        fetch: () => service.fetch('c1', 'a1'),
        rebase: () => service.rebase('c1', 'a1', { branch: 'main' }),
        switchBranch: () => service.switchBranch('c1', 'a1', 'feature/x'),
        createBranch: () => service.createBranch('c1', 'a1', { name: 'x' } as never),
        deleteBranch: () => service.deleteBranch('c1', 'a1', 'feature/x'),
        resolveConflict: () => service.resolveConflict('c1', 'a1', { path: 'a' } as never),
        prepareCleanWorkspace: () => service.prepareCleanWorkspace('c1', 'a1', { baseBranch: 'main' } as never),
        runVerifierCommands: () => service.runVerifierCommands('c1', 'a1', { commands: [] } as never),
      }),
    ).toMatchInlineSnapshot(`
      {
        "commit": "POST https://manager.test/api/agents/a1/vcs/commit, data {"message":"m"}, headers {"Authorization":"Bearer key","Content-Type":"application/json"}, timeout 600000, tls true, answers 200 404 499",
        "createBranch": "POST https://manager.test/api/agents/a1/vcs/branches, data {"name":"x"}, headers {"Authorization":"Bearer key","Content-Type":"application/json"}, timeout 600000, tls true, answers 200 404 499",
        "deleteBranch": "DELETE https://manager.test/api/agents/a1/vcs/branches/feature%2Fx, headers {"Authorization":"Bearer key","Content-Type":"application/json"}, timeout 600000, tls true, answers 200 404 499",
        "fetch": "POST https://manager.test/api/agents/a1/vcs/fetch, headers {"Authorization":"Bearer key","Content-Type":"application/json"}, timeout 600000, tls true, answers 200 404 499",
        "getBranches": "GET https://manager.test/api/agents/a1/vcs/branches, headers {"Authorization":"Bearer key","Content-Type":"application/json"}, timeout 600000, tls true, answers 200 404 499",
        "getFileDiff": "GET https://manager.test/api/agents/a1/vcs/diff, headers {"Authorization":"Bearer key","Content-Type":"application/json"}, params {"path":"a b.ts"}, timeout 600000, tls true, answers 200 404 499",
        "getStatus": "GET https://manager.test/api/agents/a1/vcs/status, headers {"Authorization":"Bearer key","Content-Type":"application/json"}, timeout 600000, tls true, answers 200 404 499",
        "prepareCleanWorkspace": "POST https://manager.test/api/agents/a1/vcs/workspace/prepare-clean, data {"baseBranch":"main"}, headers {"Authorization":"Bearer key","Content-Type":"application/json"}, timeout 600000, tls true, answers 200 404 499",
        "pull": "POST https://manager.test/api/agents/a1/vcs/pull, headers {"Authorization":"Bearer key","Content-Type":"application/json"}, timeout 600000, tls true, answers 200 404 499",
        "push": "POST https://manager.test/api/agents/a1/vcs/push, data {}, headers {"Authorization":"Bearer key","Content-Type":"application/json"}, timeout 600000, tls true, answers 200 404 499",
        "rebase": "POST https://manager.test/api/agents/a1/vcs/rebase, data {"branch":"main"}, headers {"Authorization":"Bearer key","Content-Type":"application/json"}, timeout 600000, tls true, answers 200 404 499",
        "resolveConflict": "POST https://manager.test/api/agents/a1/vcs/conflicts/resolve, data {"path":"a"}, headers {"Authorization":"Bearer key","Content-Type":"application/json"}, timeout 600000, tls true, answers 200 404 499",
        "runVerifierCommands": "POST https://manager.test/api/agents/a1/automation/verify-commands, data {"commands":[]}, headers {"Authorization":"Bearer key","Content-Type":"application/json"}, timeout 600000, tls true, answers 200 404 499",
        "stageFiles": "POST https://manager.test/api/agents/a1/vcs/stage, data {"files":["a"]}, headers {"Authorization":"Bearer key","Content-Type":"application/json"}, timeout 600000, tls true, answers 200 404 499",
        "switchBranch": "POST https://manager.test/api/agents/a1/vcs/branches/feature%2Fx/switch, headers {"Authorization":"Bearer key","Content-Type":"application/json"}, timeout 600000, tls true, answers 200 404 499",
        "unstageFiles": "POST https://manager.test/api/agents/a1/vcs/unstage, data {"files":["a"]}, headers {"Authorization":"Bearer key","Content-Type":"application/json"}, timeout 600000, tls true, answers 200 404 499",
      }
    `);
  });

  it('uses REQUEST_TIMEOUT where it did before, and no encryption for plain addresses', async () => {
    const service = await createManagerProxy(ClientAgentVcsProxyService, { endpoint: 'http://manager.test' });

    process.env.REQUEST_TIMEOUT = '1234';

    expect(await recordRequests(request, { call: () => service.getStatus('c1', 'a1') })).toMatchInlineSnapshot(`
      {
        "call": "GET http://manager.test/api/agents/a1/vcs/status, headers {"Authorization":"Bearer key","Content-Type":"application/json"}, timeout 1234, tls undefined, answers 200 404 499",
      }
    `);
  });

  it('turns every answer into the same result', async () => {
    const service = await createManagerProxy(ClientAgentVcsProxyService);

    expect(await recordAnswers(request, () => service.getStatus('c1', 'a1'))).toMatchInlineSnapshot(`
      {
        "200": [
          "returns {"value":1}",
          "debug: Proxying VCS request to https://manager.test/api/agents/a1/vcs/status for client c1, agent a1",
        ],
        "400": [
          "throws BadRequestException {"message":"m400","error":"Bad Request","statusCode":400}",
          "debug: Proxying VCS request to https://manager.test/api/agents/a1/vcs/status for client c1, agent a1",
          "error: Request to https://manager.test/api/agents/a1/vcs/status failed with status 400: m400",
        ],
        "400 of the isolation": [
          "throws BadRequestException {"message":"no runtime","error":"Bad Request","statusCode":400}",
          "debug: Proxying VCS request to https://manager.test/api/agents/a1/vcs/status for client c1, agent a1",
          "error: Request to https://manager.test/api/agents/a1/vcs/status failed with status 400: no runtime",
        ],
        "401": [
          "throws BadRequestException {"message":"Request failed: m401","error":"Bad Request","statusCode":400}",
          "debug: Proxying VCS request to https://manager.test/api/agents/a1/vcs/status for client c1, agent a1",
          "error: Request to https://manager.test/api/agents/a1/vcs/status failed with status 401: m401",
        ],
        "404": [
          "throws NotFoundException {"message":"m404","error":"Not Found","statusCode":404}",
          "debug: Proxying VCS request to https://manager.test/api/agents/a1/vcs/status for client c1, agent a1",
          "error: Request to https://manager.test/api/agents/a1/vcs/status failed with status 404: m404",
        ],
        "409": [
          "throws BadRequestException {"message":"Request failed: m409","error":"Bad Request","statusCode":400}",
          "debug: Proxying VCS request to https://manager.test/api/agents/a1/vcs/status for client c1, agent a1",
          "error: Request to https://manager.test/api/agents/a1/vcs/status failed with status 409: m409",
        ],
        "416": [
          "throws BadRequestException {"message":"Request failed: m416","error":"Bad Request","statusCode":400}",
          "debug: Proxying VCS request to https://manager.test/api/agents/a1/vcs/status for client c1, agent a1",
          "error: Request to https://manager.test/api/agents/a1/vcs/status failed with status 416: m416",
        ],
        "422 without a message": [
          "throws BadRequestException {"message":"Request failed: Request failed","error":"Bad Request","statusCode":400}",
          "debug: Proxying VCS request to https://manager.test/api/agents/a1/vcs/status for client c1, agent a1",
          "error: Request to https://manager.test/api/agents/a1/vcs/status failed with status 422: Request failed",
        ],
        "never sent": [
          "throws BadRequestException {"message":"Request setup failed: Invalid URL","error":"Bad Request","statusCode":400}",
          "debug: Proxying VCS request to https://manager.test/api/agents/a1/vcs/status for client c1, agent a1",
          "error: Error setting up request to https://manager.test/api/agents/a1/vcs/status: Invalid URL",
        ],
        "no connection": [
          "throws BadRequestException {"message":"Failed to connect to client endpoint: ECONNREFUSED","error":"Bad Request","statusCode":400}",
          "debug: Proxying VCS request to https://manager.test/api/agents/a1/vcs/status for client c1, agent a1",
          "error: No response received from https://manager.test/api/agents/a1/vcs/status: ECONNREFUSED",
        ],
        "thrown 400": [
          "throws BadRequestException {"message":"m400","error":"Bad Request","statusCode":400}",
          "debug: Proxying VCS request to https://manager.test/api/agents/a1/vcs/status for client c1, agent a1",
          "error: Request to https://manager.test/api/agents/a1/vcs/status failed (HTTP 400): m400",
        ],
        "thrown 404": [
          "throws NotFoundException {"message":"m404","error":"Not Found","statusCode":404}",
          "debug: Proxying VCS request to https://manager.test/api/agents/a1/vcs/status for client c1, agent a1",
          "error: Request to https://manager.test/api/agents/a1/vcs/status failed (HTTP 404): m404",
        ],
        "thrown 409": [
          "throws BadRequestException {"message":"Request failed: m409","error":"Bad Request","statusCode":400}",
          "debug: Proxying VCS request to https://manager.test/api/agents/a1/vcs/status for client c1, agent a1",
          "error: Request to https://manager.test/api/agents/a1/vcs/status failed (HTTP 409): m409",
        ],
        "thrown 500": [
          "throws BadRequestException {"message":"Request failed: m500","error":"Bad Request","statusCode":400}",
          "debug: Proxying VCS request to https://manager.test/api/agents/a1/vcs/status for client c1, agent a1",
          "error: Request to https://manager.test/api/agents/a1/vcs/status failed (HTTP 500): m500",
        ],
        "thrown 503 without a message": [
          "throws BadRequestException {"message":"Request failed: Request failed with status code","error":"Bad Request","statusCode":400}",
          "debug: Proxying VCS request to https://manager.test/api/agents/a1/vcs/status for client c1, agent a1",
          "error: Request to https://manager.test/api/agents/a1/vcs/status failed (HTTP 503): Request failed with status code",
        ],
        "too slow": [
          "throws BadRequestException {"message":"Failed to connect to client endpoint: timeout of 5ms","error":"Bad Request","statusCode":400}",
          "debug: Proxying VCS request to https://manager.test/api/agents/a1/vcs/status for client c1, agent a1",
          "error: No response received from https://manager.test/api/agents/a1/vcs/status: timeout of 5ms",
        ],
        "without a reason": [
          "throws BadRequestException {"message":"Request setup failed: ","error":"Bad Request","statusCode":400}",
          "debug: Proxying VCS request to https://manager.test/api/agents/a1/vcs/status for client c1, agent a1",
          "error: Error setting up request to https://manager.test/api/agents/a1/vcs/status: ",
        ],
      }
    `);
  });

  it('signs in like before', async () => {
    const tokens = { oidcIssuer: 'https://login.test', oidcClientId: 'id', oidcClientSecret: 'secret' };
    const withToken = await createManagerProxy(ClientAgentVcsProxyService, {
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
      const service = await createManagerProxy(ClientAgentVcsProxyService, workspace);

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
