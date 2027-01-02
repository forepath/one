import axios from 'axios';

import { createManagerProxy, recordAnswers, recordRequests } from '../testing/agent-manager.testing';

import { WorkspaceHostService } from './workspace-host.service';

jest.mock('axios');

const request = jest.mocked(axios.request);
/** Stands for the shared state of the agent managers, which knows nothing yet. */
const askAtOnce = (_id: unknown, ask: unknown) => (ask as () => unknown)();

/** How it talks to the agent manager of a workspace, recorded from the time when it was part of the proxy for agents. */
describe('WorkspaceHostService and the agent manager', () => {
  afterEach(() => jest.useRealTimers());

  it('sends the same requests', async () => {
    const host = await createManagerProxy(WorkspaceHostService, {}, askAtOnce);

    expect(
      await recordRequests(request, {
        getConfiguration: () => host.getConfiguration('c1'),
        getIsolation: () => host.getIsolation('c1'),
        ping: () => host.ping('c1'),
        probeIsolation: () => host.probeIsolation('c1'),
      }),
    ).toMatchInlineSnapshot(`
      {
        "getConfiguration": "GET https://manager.test/api/config, headers {"Authorization":"Bearer key","Content-Type":"application/json"}, timeout 5000, tls true, answers 200 404 499",
        "getIsolation": "GET https://manager.test/api/isolation, headers {"Authorization":"Bearer key","Content-Type":"application/json"}, timeout 10000, tls true, answers 200 404 499",
        "ping": "GET https://manager.test/api/health, timeout 5000, tls true, answers 200 404 499 500",
        "probeIsolation": "POST https://manager.test/api/isolation/probe, headers {"Authorization":"Bearer key","Content-Type":"application/json"}, timeout 300000, tls true, answers 200 404 499",
      }
    `);
  });

  it('reports every answer about the isolation as the proxy for agents does', async () => {
    const host = await createManagerProxy(WorkspaceHostService, {}, askAtOnce);

    expect(await recordAnswers(request, () => host.getIsolation('c1'))).toMatchInlineSnapshot(`
      {
        "200": [
          "returns {"value":1}",
          "debug: Proxying request to https://manager.test/api/isolation for client c1",
        ],
        "400": [
          "throws BadRequestException {"message":"m400","error":"Bad Request","statusCode":400}",
          "debug: Proxying request to https://manager.test/api/isolation for client c1",
          "error: Request to https://manager.test/api/isolation failed with status 400: m400",
        ],
        "400 of the isolation": [
          "throws BadRequestException {"statusCode":400,"error":"Bad Request","message":"no runtime","code":"E_ISOLATION_RUNTIME_FAILED"}",
          "debug: Proxying request to https://manager.test/api/isolation for client c1",
          "error: Request to https://manager.test/api/isolation failed with status 400: no runtime",
        ],
        "401": [
          "throws BadRequestException {"message":"Request failed: m401","error":"Bad Request","statusCode":400}",
          "debug: Proxying request to https://manager.test/api/isolation for client c1",
          "error: Request to https://manager.test/api/isolation failed with status 401: m401",
        ],
        "404": [
          "throws NotFoundException {"message":"m404","error":"Not Found","statusCode":404}",
          "debug: Proxying request to https://manager.test/api/isolation for client c1",
          "error: Request to https://manager.test/api/isolation failed with status 404: m404",
        ],
        "409": [
          "throws ConflictException {"message":"m409","error":"Conflict","statusCode":409}",
          "debug: Proxying request to https://manager.test/api/isolation for client c1",
          "error: Request to https://manager.test/api/isolation failed with status 409: m409",
        ],
        "416": [
          "throws BadRequestException {"message":"Request failed: m416","error":"Bad Request","statusCode":400}",
          "debug: Proxying request to https://manager.test/api/isolation for client c1",
          "error: Request to https://manager.test/api/isolation failed with status 416: m416",
        ],
        "422 without a message": [
          "throws BadRequestException {"message":"Request failed: Request failed","error":"Bad Request","statusCode":400}",
          "debug: Proxying request to https://manager.test/api/isolation for client c1",
          "error: Request to https://manager.test/api/isolation failed with status 422: Request failed",
        ],
        "never sent": [
          "throws BadRequestException {"message":"Request setup failed: Invalid URL","error":"Bad Request","statusCode":400}",
          "debug: Proxying request to https://manager.test/api/isolation for client c1",
          "error: Error setting up request to https://manager.test/api/isolation: Invalid URL",
        ],
        "no connection": [
          "throws BadRequestException {"message":"Failed to connect to client endpoint: ECONNREFUSED","error":"Bad Request","statusCode":400}",
          "debug: Proxying request to https://manager.test/api/isolation for client c1",
          "error: No response received from https://manager.test/api/isolation: ECONNREFUSED",
        ],
        "thrown 400": [
          "throws BadRequestException {"message":"m400","error":"Bad Request","statusCode":400}",
          "debug: Proxying request to https://manager.test/api/isolation for client c1",
          "error: Request to https://manager.test/api/isolation failed (HTTP 400): m400",
        ],
        "thrown 404": [
          "throws NotFoundException {"message":"m404","error":"Not Found","statusCode":404}",
          "debug: Proxying request to https://manager.test/api/isolation for client c1",
          "error: Request to https://manager.test/api/isolation failed (HTTP 404): m404",
        ],
        "thrown 409": [
          "throws BadRequestException {"message":"Request failed: m409","error":"Bad Request","statusCode":400}",
          "debug: Proxying request to https://manager.test/api/isolation for client c1",
          "error: Request to https://manager.test/api/isolation failed (HTTP 409): m409",
        ],
        "thrown 500": [
          "throws BadRequestException {"message":"Request failed: m500","error":"Bad Request","statusCode":400}",
          "debug: Proxying request to https://manager.test/api/isolation for client c1",
          "error: Request to https://manager.test/api/isolation failed (HTTP 500): m500",
        ],
        "thrown 503 without a message": [
          "throws BadRequestException {"message":"Request failed: Request failed with status code","error":"Bad Request","statusCode":400}",
          "debug: Proxying request to https://manager.test/api/isolation for client c1",
          "error: Request to https://manager.test/api/isolation failed (HTTP 503): Request failed with status code",
        ],
        "too slow": [
          "throws BadRequestException {"message":"Request timed out after 10 minutes. The operation may still be processing on the remote server.","error":"Bad Request","statusCode":400}",
          "debug: Proxying request to https://manager.test/api/isolation for client c1",
          "error: Request to https://manager.test/api/isolation timed out after 10 minutes for client c1",
        ],
        "without a reason": [
          "throws BadRequestException {"message":"Request setup failed: ","error":"Bad Request","statusCode":400}",
          "debug: Proxying request to https://manager.test/api/isolation for client c1",
          "error: Error setting up request to https://manager.test/api/isolation: ",
        ],
      }
    `);
  });

  it('reports every answer about the configuration without an error', async () => {
    const host = await createManagerProxy(WorkspaceHostService, {}, askAtOnce);

    expect(await recordAnswers(request, () => host.getConfiguration('c1'))).toMatchInlineSnapshot(`
      {
        "200": [
          "returns {"value":1}",
          "debug: Fetching config from https://manager.test/api/config for client c1",
        ],
        "400": [
          "returns undefined",
          "debug: Fetching config from https://manager.test/api/config for client c1",
          "warn: Failed to fetch config from https://manager.test/api/config for client c1: status 400",
        ],
        "400 of the isolation": [
          "returns undefined",
          "debug: Fetching config from https://manager.test/api/config for client c1",
          "warn: Failed to fetch config from https://manager.test/api/config for client c1: status 400",
        ],
        "401": [
          "returns undefined",
          "debug: Fetching config from https://manager.test/api/config for client c1",
          "warn: Failed to fetch config from https://manager.test/api/config for client c1: status 401",
        ],
        "404": [
          "returns undefined",
          "debug: Fetching config from https://manager.test/api/config for client c1",
          "warn: Failed to fetch config from https://manager.test/api/config for client c1: status 404",
        ],
        "409": [
          "returns undefined",
          "debug: Fetching config from https://manager.test/api/config for client c1",
          "warn: Failed to fetch config from https://manager.test/api/config for client c1: status 409",
        ],
        "416": [
          "returns undefined",
          "debug: Fetching config from https://manager.test/api/config for client c1",
          "warn: Failed to fetch config from https://manager.test/api/config for client c1: status 416",
        ],
        "422 without a message": [
          "returns undefined",
          "debug: Fetching config from https://manager.test/api/config for client c1",
          "warn: Failed to fetch config from https://manager.test/api/config for client c1: status 422",
        ],
        "never sent": [
          "returns undefined",
          "debug: Fetching config from https://manager.test/api/config for client c1",
          "warn: Error setting up config request for client c1: Invalid URL",
        ],
        "no connection": [
          "returns undefined",
          "debug: Fetching config from https://manager.test/api/config for client c1",
          "warn: No response received when fetching config for client c1: ECONNREFUSED",
        ],
        "thrown 400": [
          "returns undefined",
          "debug: Fetching config from https://manager.test/api/config for client c1",
          "warn: Failed to fetch config for client c1: 400 Request failed with status code",
        ],
        "thrown 404": [
          "returns undefined",
          "debug: Fetching config from https://manager.test/api/config for client c1",
          "warn: Failed to fetch config for client c1: 404 Request failed with status code",
        ],
        "thrown 409": [
          "returns undefined",
          "debug: Fetching config from https://manager.test/api/config for client c1",
          "warn: Failed to fetch config for client c1: 409 Request failed with status code",
        ],
        "thrown 500": [
          "returns undefined",
          "debug: Fetching config from https://manager.test/api/config for client c1",
          "warn: Failed to fetch config for client c1: 500 Request failed with status code",
        ],
        "thrown 503 without a message": [
          "returns undefined",
          "debug: Fetching config from https://manager.test/api/config for client c1",
          "warn: Failed to fetch config for client c1: 503 Request failed with status code",
        ],
        "too slow": [
          "returns undefined",
          "debug: Fetching config from https://manager.test/api/config for client c1",
          "warn: No response received when fetching config for client c1: timeout of 5ms",
        ],
        "without a reason": [
          "returns undefined",
          "debug: Fetching config from https://manager.test/api/config for client c1",
          "warn: Error setting up config request for client c1: ",
        ],
      }
    `);
  });

  it('reports every answer about the reachability without an error', async () => {
    const host = await createManagerProxy(WorkspaceHostService, {}, askAtOnce);

    jest.useFakeTimers({ now: 0 });
    expect(await recordAnswers(request, () => host.ping('c1'))).toMatchInlineSnapshot(`
      {
        "200": [
          "returns {"reachable":true,"checkedAt":"1970-01-01T00:00:00.000Z"}",
        ],
        "400": [
          "returns {"reachable":false,"error":"Workspace health check failed (HTTP 400)","checkedAt":"1970-01-01T00:00:00.000Z"}",
        ],
        "400 of the isolation": [
          "returns {"reachable":false,"error":"Workspace health check failed (HTTP 400)","checkedAt":"1970-01-01T00:00:00.000Z"}",
        ],
        "401": [
          "returns {"reachable":false,"error":"Workspace health check failed (HTTP 401)","checkedAt":"1970-01-01T00:00:00.000Z"}",
        ],
        "404": [
          "returns {"reachable":false,"error":"Workspace health check failed (HTTP 404)","checkedAt":"1970-01-01T00:00:00.000Z"}",
        ],
        "409": [
          "returns {"reachable":false,"error":"Workspace health check failed (HTTP 409)","checkedAt":"1970-01-01T00:00:00.000Z"}",
        ],
        "416": [
          "returns {"reachable":false,"error":"Workspace health check failed (HTTP 416)","checkedAt":"1970-01-01T00:00:00.000Z"}",
        ],
        "422 without a message": [
          "returns {"reachable":false,"error":"Workspace health check failed (HTTP 422)","checkedAt":"1970-01-01T00:00:00.000Z"}",
        ],
        "never sent": [
          "returns {"reachable":false,"error":"Failed to connect to client endpoint: Invalid URL","checkedAt":"1970-01-01T00:00:00.000Z"}",
          "debug: Ping failed for client c1: Failed to connect to client endpoint: Invalid URL",
        ],
        "no connection": [
          "returns {"reachable":false,"error":"Failed to connect to client endpoint: ECONNREFUSED","checkedAt":"1970-01-01T00:00:00.000Z"}",
          "debug: Ping failed for client c1: Failed to connect to client endpoint: ECONNREFUSED",
        ],
        "thrown 400": [
          "returns {"reachable":false,"error":"Failed to connect to client endpoint: Request failed with status code","checkedAt":"1970-01-01T00:00:00.000Z"}",
          "debug: Ping failed for client c1: Failed to connect to client endpoint: Request failed with status code",
        ],
        "thrown 404": [
          "returns {"reachable":false,"error":"Failed to connect to client endpoint: Request failed with status code","checkedAt":"1970-01-01T00:00:00.000Z"}",
          "debug: Ping failed for client c1: Failed to connect to client endpoint: Request failed with status code",
        ],
        "thrown 409": [
          "returns {"reachable":false,"error":"Failed to connect to client endpoint: Request failed with status code","checkedAt":"1970-01-01T00:00:00.000Z"}",
          "debug: Ping failed for client c1: Failed to connect to client endpoint: Request failed with status code",
        ],
        "thrown 500": [
          "returns {"reachable":false,"error":"Failed to connect to client endpoint: Request failed with status code","checkedAt":"1970-01-01T00:00:00.000Z"}",
          "debug: Ping failed for client c1: Failed to connect to client endpoint: Request failed with status code",
        ],
        "thrown 503 without a message": [
          "returns {"reachable":false,"error":"Failed to connect to client endpoint: Request failed with status code","checkedAt":"1970-01-01T00:00:00.000Z"}",
          "debug: Ping failed for client c1: Failed to connect to client endpoint: Request failed with status code",
        ],
        "too slow": [
          "returns {"reachable":false,"error":"Workspace did not respond within 5s","checkedAt":"1970-01-01T00:00:00.000Z"}",
          "debug: Ping failed for client c1: Workspace did not respond within 5s",
        ],
        "without a reason": [
          "returns {"reachable":false,"error":"Failed to connect to client endpoint: ","checkedAt":"1970-01-01T00:00:00.000Z"}",
          "debug: Ping failed for client c1: Failed to connect to client endpoint: ",
        ],
      }
    `);
  });
});
