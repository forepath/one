import { AuthenticationType } from '@forepath/identity/backend';
import axios from 'axios';

import { createManagerProxy, recordAnswers, recordOutcome, recordRequests } from '../testing/agent-manager.testing';

import { ClientAgentFileSystemProxyService } from './client-agent-file-system-proxy.service';

jest.mock('axios');

const request = jest.mocked(axios.request);

/** How it talks to the agent manager of a workspace, recorded from the time when it had HTTP code of its own. */
describe('ClientAgentFileSystemProxyService and the agent manager', () => {
  const before = process.env.REQUEST_TIMEOUT;

  beforeEach(() => delete process.env.REQUEST_TIMEOUT);

  afterEach(() => {
    if (before === undefined) delete process.env.REQUEST_TIMEOUT;
    else process.env.REQUEST_TIMEOUT = before;
  });

  it('sends the same requests', async () => {
    const service = await createManagerProxy(ClientAgentFileSystemProxyService);

    expect(
      await recordRequests(
        request,
        {
          probeFile: () => service.probeFile('c1', 'a1', 'a/b.txt'),
          readFile: () => service.readFile('c1', 'a1', 'a/b.txt', 'app', { range: 'bytes=0-1', download: true }),
          writeFile: () =>
            service.writeFile('c1', 'a1', 'b.txt', Buffer.from('x'), 'app', {
              contentRange: 'r',
              uploadId: 'u',
              fileType: 'text',
              contentType: 'text/plain',
            }),
          listDirectory: () => service.listDirectory('c1', 'a1', 'src', 'app', true),
          createFileOrDirectory: () => service.createFileOrDirectory('c1', 'a1', 'b', { type: 'file' } as never),
          deleteFileOrDirectory: () => service.deleteFileOrDirectory('c1', 'a1', 'b'),
          moveFileOrDirectory: () => service.moveFileOrDirectory('c1', 'a1', 'b', { destination: 'c' } as never),
          writeSystemFile: () => service.writeSystemFile('c1', 'a1', '/etc/x', Buffer.from('x')),
          createSystemFileOrDirectory: () =>
            service.createSystemFileOrDirectory('c1', 'a1', '/etc/x', { type: 'file' } as never),
          deleteSystemFileOrDirectory: () => service.deleteSystemFileOrDirectory('c1', 'a1', '/etc/x'),
          listSystemDirectory: () => service.listSystemDirectory('c1', 'a1', '/etc'),
          signalWorkspaceIndexRebuild: () => service.signalWorkspaceIndexRebuild('c1', 'a1'),
        },
        Buffer.from('x'),
      ),
    ).toMatchInlineSnapshot(`
      {
        "createFileOrDirectory": "POST https://manager.test/api/agents/a1/files/b, data {"type":"file"}, headers {"Authorization":"Bearer key","Content-Type":"application/json"}, tls true, answers 200 404 499",
        "createSystemFileOrDirectory": "POST https://manager.test/api/agents/a1/system-files/%2Fetc%2Fx, data {"type":"file"}, headers {"Authorization":"Bearer key","Content-Type":"application/json"}, tls true, answers 200 404 499",
        "deleteFileOrDirectory": "DELETE https://manager.test/api/agents/a1/files/b, headers {"Authorization":"Bearer key","Content-Type":"application/json"}, tls true, answers 200 404 499",
        "deleteSystemFileOrDirectory": "DELETE https://manager.test/api/agents/a1/system-files/%2Fetc%2Fx, headers {"Authorization":"Bearer key","Content-Type":"application/json"}, tls true, answers 200 404 499",
        "listDirectory": "GET https://manager.test/api/agents/a1/files, headers {"Authorization":"Bearer key","Content-Type":"application/json"}, params {"path":"src","refresh":"true"}, tls true, answers 200 404 499",
        "listSystemDirectory": "GET https://manager.test/api/agents/a1/system-files, headers {"Authorization":"Bearer key","Content-Type":"application/json"}, params {"path":"/etc"}, tls true, answers 200 404 499",
        "moveFileOrDirectory": "PATCH https://manager.test/api/agents/a1/files/b, data {"destination":"c"}, headers {"Authorization":"Bearer key","Content-Type":"application/json"}, tls true, answers 200 404 499",
        "probeFile": "HEAD https://manager.test/api/agents/a1/files/a%2Fb.txt, headers {"Authorization":"Bearer key","Content-Type":"application/octet-stream"}, responseType "arraybuffer", tls true, answers 200 404 499",
        "readFile": "GET https://manager.test/api/agents/a1/files/a%2Fb.txt, headers {"Range":"bytes=0-1","Authorization":"Bearer key","Content-Type":"application/octet-stream"}, params {"download":"true"}, responseType "arraybuffer", tls true, answers 200 404 499",
        "signalWorkspaceIndexRebuild": "POST https://manager.test/api/agents/a1/workspace-index/rebuild-signal, headers {"Authorization":"Bearer key","Content-Type":"application/json"}, tls true, answers 200 404 499",
        "writeFile": "PUT https://manager.test/api/agents/a1/files/b.txt, data <x>, headers {"Content-Range":"r","X-Upload-Id":"u","X-File-Type":"text","Authorization":"Bearer key","Content-Type":"text/plain"}, responseType "arraybuffer", tls true, answers 200 404 499",
        "writeSystemFile": "PUT https://manager.test/api/agents/a1/system-files/%2Fetc%2Fx, data <x>, headers {"Authorization":"Bearer key","Content-Type":"application/octet-stream"}, responseType "arraybuffer", tls true, answers 200 404 499",
      }
    `);
  });

  it('uses REQUEST_TIMEOUT where it did before, and no encryption for plain addresses', async () => {
    const service = await createManagerProxy(ClientAgentFileSystemProxyService, { endpoint: 'http://manager.test' });

    process.env.REQUEST_TIMEOUT = '1234';

    expect(await recordRequests(request, { call: () => service.listDirectory('c1', 'a1') })).toMatchInlineSnapshot(`
      {
        "call": "GET http://manager.test/api/agents/a1/files, headers {"Authorization":"Bearer key","Content-Type":"application/json"}, tls undefined, answers 200 404 499",
      }
    `);
  });

  it('turns every answer into the same result', async () => {
    const service = await createManagerProxy(ClientAgentFileSystemProxyService);

    expect(await recordAnswers(request, () => service.listDirectory('c1', 'a1'))).toMatchInlineSnapshot(`
      {
        "200": [
          "returns {"value":1}",
          "debug: Proxying file system request to https://manager.test/api/agents/a1/files for client c1, agent a1",
        ],
        "400": [
          "throws BadRequestException {"message":"m400","error":"Bad Request","statusCode":400}",
          "debug: Proxying file system request to https://manager.test/api/agents/a1/files for client c1, agent a1",
          "error: Request to https://manager.test/api/agents/a1/files failed with status 400: m400",
        ],
        "400 of the isolation": [
          "throws BadRequestException {"message":"no runtime","error":"Bad Request","statusCode":400}",
          "debug: Proxying file system request to https://manager.test/api/agents/a1/files for client c1, agent a1",
          "error: Request to https://manager.test/api/agents/a1/files failed with status 400: no runtime",
        ],
        "401": [
          "throws BadRequestException {"message":"Request failed: m401","error":"Bad Request","statusCode":400}",
          "debug: Proxying file system request to https://manager.test/api/agents/a1/files for client c1, agent a1",
          "error: Request to https://manager.test/api/agents/a1/files failed with status 401: m401",
        ],
        "404": [
          "throws NotFoundException {"message":"m404","error":"Not Found","statusCode":404}",
          "debug: Proxying file system request to https://manager.test/api/agents/a1/files for client c1, agent a1",
          "error: Request to https://manager.test/api/agents/a1/files failed with status 404: m404",
        ],
        "409": [
          "throws BadRequestException {"message":"Request failed: m409","error":"Bad Request","statusCode":400}",
          "debug: Proxying file system request to https://manager.test/api/agents/a1/files for client c1, agent a1",
          "error: Request to https://manager.test/api/agents/a1/files failed with status 409: m409",
        ],
        "416": [
          "throws BadRequestException {"message":"Request failed: m416","error":"Bad Request","statusCode":400}",
          "debug: Proxying file system request to https://manager.test/api/agents/a1/files for client c1, agent a1",
          "error: Request to https://manager.test/api/agents/a1/files failed with status 416: m416",
        ],
        "422 without a message": [
          "throws BadRequestException {"message":"Request failed: Request failed","error":"Bad Request","statusCode":400}",
          "debug: Proxying file system request to https://manager.test/api/agents/a1/files for client c1, agent a1",
          "error: Request to https://manager.test/api/agents/a1/files failed with status 422: Request failed",
        ],
        "never sent": [
          "throws BadRequestException {"message":"Request setup failed: Invalid URL","error":"Bad Request","statusCode":400}",
          "debug: Proxying file system request to https://manager.test/api/agents/a1/files for client c1, agent a1",
          "error: Error setting up request to https://manager.test/api/agents/a1/files: Invalid URL",
        ],
        "no connection": [
          "throws BadRequestException {"message":"Failed to connect to client endpoint: ECONNREFUSED","error":"Bad Request","statusCode":400}",
          "debug: Proxying file system request to https://manager.test/api/agents/a1/files for client c1, agent a1",
          "error: No response received from https://manager.test/api/agents/a1/files: ECONNREFUSED",
        ],
        "thrown 400": [
          "throws BadRequestException {"message":"m400","error":"Bad Request","statusCode":400}",
          "debug: Proxying file system request to https://manager.test/api/agents/a1/files for client c1, agent a1",
          "error: Request to https://manager.test/api/agents/a1/files failed (HTTP 400): m400",
        ],
        "thrown 404": [
          "throws NotFoundException {"message":"m404","error":"Not Found","statusCode":404}",
          "debug: Proxying file system request to https://manager.test/api/agents/a1/files for client c1, agent a1",
          "error: Request to https://manager.test/api/agents/a1/files failed (HTTP 404): m404",
        ],
        "thrown 409": [
          "throws BadRequestException {"message":"Request failed: m409","error":"Bad Request","statusCode":400}",
          "debug: Proxying file system request to https://manager.test/api/agents/a1/files for client c1, agent a1",
          "error: Request to https://manager.test/api/agents/a1/files failed (HTTP 409): m409",
        ],
        "thrown 500": [
          "throws BadRequestException {"message":"Request failed: m500","error":"Bad Request","statusCode":400}",
          "debug: Proxying file system request to https://manager.test/api/agents/a1/files for client c1, agent a1",
          "error: Request to https://manager.test/api/agents/a1/files failed (HTTP 500): m500",
        ],
        "thrown 503 without a message": [
          "throws BadRequestException {"message":"Request failed: Request failed","error":"Bad Request","statusCode":400}",
          "debug: Proxying file system request to https://manager.test/api/agents/a1/files for client c1, agent a1",
          "error: Request to https://manager.test/api/agents/a1/files failed (HTTP 503): Request failed",
        ],
        "too slow": [
          "throws BadRequestException {"message":"Failed to connect to client endpoint: timeout of 5ms","error":"Bad Request","statusCode":400}",
          "debug: Proxying file system request to https://manager.test/api/agents/a1/files for client c1, agent a1",
          "error: No response received from https://manager.test/api/agents/a1/files: timeout of 5ms",
        ],
        "without a reason": [
          "throws BadRequestException {"message":"Request setup failed: ","error":"Bad Request","statusCode":400}",
          "debug: Proxying file system request to https://manager.test/api/agents/a1/files for client c1, agent a1",
          "error: Error setting up request to https://manager.test/api/agents/a1/files: ",
        ],
      }
    `);
  });

  it('answers in the same way as before for bytes and for the signal to build the index again', async () => {
    const service = await createManagerProxy(ClientAgentFileSystemProxyService);

    expect(await recordAnswers(request, () => service.writeFile('c1', 'a1', 'b', Buffer.from('x'))))
      .toMatchInlineSnapshot(`
      {
        "200": [
          "returns undefined",
          "debug: Proxying binary file request to https://manager.test/api/agents/a1/files/b for client c1, agent a1",
        ],
        "400": [
          "throws BadRequestException {"message":"m400","error":"Bad Request","statusCode":400}",
          "debug: Proxying binary file request to https://manager.test/api/agents/a1/files/b for client c1, agent a1",
          "error: Request to https://manager.test/api/agents/a1/files/b failed with status 400: m400",
        ],
        "400 of the isolation": [
          "throws BadRequestException {"message":"no runtime","error":"Bad Request","statusCode":400}",
          "debug: Proxying binary file request to https://manager.test/api/agents/a1/files/b for client c1, agent a1",
          "error: Request to https://manager.test/api/agents/a1/files/b failed with status 400: no runtime",
        ],
        "401": [
          "throws BadRequestException {"message":"Request failed: m401","error":"Bad Request","statusCode":400}",
          "debug: Proxying binary file request to https://manager.test/api/agents/a1/files/b for client c1, agent a1",
          "error: Request to https://manager.test/api/agents/a1/files/b failed with status 401: m401",
        ],
        "404": [
          "throws NotFoundException {"message":"m404","error":"Not Found","statusCode":404}",
          "debug: Proxying binary file request to https://manager.test/api/agents/a1/files/b for client c1, agent a1",
          "error: Request to https://manager.test/api/agents/a1/files/b failed with status 404: m404",
        ],
        "409": [
          "throws BadRequestException {"message":"Request failed: m409","error":"Bad Request","statusCode":400}",
          "debug: Proxying binary file request to https://manager.test/api/agents/a1/files/b for client c1, agent a1",
          "error: Request to https://manager.test/api/agents/a1/files/b failed with status 409: m409",
        ],
        "416": [
          "returns undefined",
          "debug: Proxying binary file request to https://manager.test/api/agents/a1/files/b for client c1, agent a1",
        ],
        "422 without a message": [
          "throws BadRequestException {"message":"Request failed: Request failed","error":"Bad Request","statusCode":400}",
          "debug: Proxying binary file request to https://manager.test/api/agents/a1/files/b for client c1, agent a1",
          "error: Request to https://manager.test/api/agents/a1/files/b failed with status 422: Request failed",
        ],
        "never sent": [
          "throws BadRequestException {"message":"Request setup failed: Invalid URL","error":"Bad Request","statusCode":400}",
          "debug: Proxying binary file request to https://manager.test/api/agents/a1/files/b for client c1, agent a1",
          "error: Error setting up request to https://manager.test/api/agents/a1/files/b: Invalid URL",
        ],
        "no connection": [
          "throws BadRequestException {"message":"Failed to connect to client endpoint: ECONNREFUSED","error":"Bad Request","statusCode":400}",
          "debug: Proxying binary file request to https://manager.test/api/agents/a1/files/b for client c1, agent a1",
          "error: No response received from https://manager.test/api/agents/a1/files/b: ECONNREFUSED",
        ],
        "thrown 400": [
          "throws BadRequestException {"message":"m400","error":"Bad Request","statusCode":400}",
          "debug: Proxying binary file request to https://manager.test/api/agents/a1/files/b for client c1, agent a1",
          "error: Request to https://manager.test/api/agents/a1/files/b failed (HTTP 400): m400",
        ],
        "thrown 404": [
          "throws NotFoundException {"message":"m404","error":"Not Found","statusCode":404}",
          "debug: Proxying binary file request to https://manager.test/api/agents/a1/files/b for client c1, agent a1",
          "error: Request to https://manager.test/api/agents/a1/files/b failed (HTTP 404): m404",
        ],
        "thrown 409": [
          "throws BadRequestException {"message":"Request failed: m409","error":"Bad Request","statusCode":400}",
          "debug: Proxying binary file request to https://manager.test/api/agents/a1/files/b for client c1, agent a1",
          "error: Request to https://manager.test/api/agents/a1/files/b failed (HTTP 409): m409",
        ],
        "thrown 500": [
          "throws BadRequestException {"message":"Request failed: m500","error":"Bad Request","statusCode":400}",
          "debug: Proxying binary file request to https://manager.test/api/agents/a1/files/b for client c1, agent a1",
          "error: Request to https://manager.test/api/agents/a1/files/b failed (HTTP 500): m500",
        ],
        "thrown 503 without a message": [
          "throws BadRequestException {"message":"Request failed: Request failed","error":"Bad Request","statusCode":400}",
          "debug: Proxying binary file request to https://manager.test/api/agents/a1/files/b for client c1, agent a1",
          "error: Request to https://manager.test/api/agents/a1/files/b failed (HTTP 503): Request failed",
        ],
        "too slow": [
          "throws BadRequestException {"message":"Failed to connect to client endpoint: timeout of 5ms","error":"Bad Request","statusCode":400}",
          "debug: Proxying binary file request to https://manager.test/api/agents/a1/files/b for client c1, agent a1",
          "error: No response received from https://manager.test/api/agents/a1/files/b: timeout of 5ms",
        ],
        "without a reason": [
          "throws BadRequestException {"message":"Request setup failed: ","error":"Bad Request","statusCode":400}",
          "debug: Proxying binary file request to https://manager.test/api/agents/a1/files/b for client c1, agent a1",
          "error: Error setting up request to https://manager.test/api/agents/a1/files/b: ",
        ],
      }
    `);
    expect(await recordAnswers(request, () => service.signalWorkspaceIndexRebuild('c1', 'a1'))).toMatchInlineSnapshot(`
      {
        "200": [
          "returns undefined",
        ],
        "400": [
          "throws BadRequestException {"message":"m400","error":"Bad Request","statusCode":400}",
        ],
        "400 of the isolation": [
          "throws BadRequestException {"message":"no runtime","error":"Bad Request","statusCode":400}",
        ],
        "401": [
          "throws BadRequestException {"message":"Request failed: m401","error":"Bad Request","statusCode":400}",
        ],
        "404": [
          "throws NotFoundException {"message":"m404","error":"Not Found","statusCode":404}",
        ],
        "409": [
          "throws BadRequestException {"message":"Request failed: m409","error":"Bad Request","statusCode":400}",
        ],
        "416": [
          "throws BadRequestException {"message":"Request failed: m416","error":"Bad Request","statusCode":400}",
        ],
        "422 without a message": [
          "throws BadRequestException {"message":"Request failed: Request failed","error":"Bad Request","statusCode":400}",
        ],
        "never sent": [
          "returns undefined",
          "warn: Workspace rebuild signal failed for agent a1: Invalid URL",
        ],
        "no connection": [
          "returns undefined",
          "warn: Workspace rebuild signal failed for agent a1: ECONNREFUSED",
        ],
        "thrown 400": [
          "returns undefined",
          "warn: Workspace rebuild signal failed for agent a1: Request failed with status code",
        ],
        "thrown 404": [
          "returns undefined",
          "warn: Workspace rebuild signal failed for agent a1: Request failed with status code",
        ],
        "thrown 409": [
          "returns undefined",
          "warn: Workspace rebuild signal failed for agent a1: Request failed with status code",
        ],
        "thrown 500": [
          "returns undefined",
          "warn: Workspace rebuild signal failed for agent a1: Request failed with status code",
        ],
        "thrown 503 without a message": [
          "returns undefined",
          "warn: Workspace rebuild signal failed for agent a1: Request failed with status code",
        ],
        "too slow": [
          "returns undefined",
          "warn: Workspace rebuild signal failed for agent a1: timeout of 5ms",
        ],
        "without a reason": [
          "returns undefined",
          "warn: Workspace rebuild signal failed for agent a1: ",
        ],
      }
    `);
  });

  it('signs in like before', async () => {
    const tokens = { oidcIssuer: 'https://login.test', oidcClientId: 'id', oidcClientSecret: 'secret' };
    const withToken = await createManagerProxy(ClientAgentFileSystemProxyService, {
      authenticationType: AuthenticationType.OIDC,
      ...tokens,
    });

    request.mockClear();
    request.mockResolvedValue({ status: 200, data: {}, headers: {} });

    {
      const service = withToken;

      await service.listDirectory('c1', 'a1');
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
      const service = await createManagerProxy(ClientAgentFileSystemProxyService, workspace);

      refused.push(...(await recordOutcome(() => service.listDirectory('c1', 'a1'))));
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
