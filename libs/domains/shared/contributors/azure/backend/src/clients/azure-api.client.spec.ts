import { type FakeResponse, fakeHttp } from '@forepath/shared/backend/util-cloud-providers/testing';

import { AZURE_TEST_CREDENTIALS, AZURE_TEST_ID, fakeAzure } from '../testing/azure.testing';

import { AzureApiClient } from './azure-api.client';

const OPERATION = 'https://management.azure.com/operations/1?api-version=1';

afterEach(() => jest.restoreAllMocks());

describe('AzureApiClient', () => {
  let api: AzureApiClient;

  beforeEach(() => {
    api = new AzureApiClient(AZURE_TEST_CREDENTIALS, 1);
  });

  it.each([
    ['tenantId', 'Azure tenant ID'],
    ['clientId', 'Azure client ID'],
    ['subscriptionId', 'Azure subscription ID'],
  ])('refuses a %s that is no id', (name, label) => {
    expect(() => new AzureApiClient({ ...AZURE_TEST_CREDENTIALS, [name]: '../evil' }, 1)).toThrow(`Invalid ${label}`);
  });

  describe('accessToken', () => {
    it('signs in once and keeps the token', async () => {
      const requests = fakeAzure();

      await expect(api.accessToken()).resolves.toBe('t');
      await api.accessToken();
      expect(requests).toHaveLength(1);
      expect(requests[0].url).toBe(`https://login.microsoftonline.com/${AZURE_TEST_ID}/oauth2/v2.0/token`);
      expect(Object.fromEntries(new URLSearchParams(requests[0].config.data))).toMatchObject({
        grant_type: 'client_credentials',
        scope: 'https://management.azure.com/.default',
      });
    });

    it('signs in again shortly before the token expires', async () => {
      const requests = fakeAzure();
      const now = Date.now();
      const clock = jest.spyOn(Date, 'now').mockReturnValue(now);

      await api.accessToken();
      clock.mockReturnValue(now + 3299_000);
      await api.accessToken();
      expect(requests).toHaveLength(1);
      clock.mockReturnValue(now + 3301_000);
      await api.accessToken();
      expect(requests).toHaveLength(2);
    });

    it('needs a token in the answer', async () => {
      fakeHttp(() => ({ data: {} }));
      await expect(api.accessToken()).rejects.toMatchObject({ code: 'credentials' });
    });
  });

  describe('request', () => {
    it('sends version, token and a body for actions', async () => {
      const requests = fakeAzure();

      await api.request('POST', '/x', '2024-01-01', undefined, { a: 'b' });
      expect(requests[1].config).toMatchObject({
        url: 'https://management.azure.com/x',
        data: {},
        params: { 'api-version': '2024-01-01', a: 'b' },
        headers: { Authorization: 'Bearer t' },
      });
    });

    it.each([
      ['SkuNotAvailable', 409, 'capacity', 'no stock'],
      ['QuotaExceeded', 409, 'conflict', 'quota of the subscription is used up'],
      ['AuthorizationFailed', 403, 'forbidden', 'lacks a required permission'],
      ['Other', 400, 'invalid_input', 'no stock'],
    ])('explains %s (HTTP %i)', async (code, status, expected, text) => {
      fakeAzure(() => ({ status, data: { error: { code, message: 'no stock' } } }));

      const error = await api.request('GET', '/x', '1').catch((failure: Error) => failure);

      expect(error).toMatchObject({ code: expected, providerCode: code });
      expect((error as Error).message).toContain(text);
    });

    it('never tells whose permission is missing', async () => {
      fakeAzure(() => ({
        status: 403,
        data: { error: { code: 'AuthorizationFailed', message: `client ${AZURE_TEST_ID}` } },
      }));
      await expect(api.request('GET', '/x', '1')).rejects.not.toThrow(AZURE_TEST_ID);
    });
  });

  describe('requestAndWait', () => {
    const answerWith = (first: FakeResponse, ...polls: FakeResponse[]) =>
      fakeAzure((_method, url) => (url.endsWith('/operations/1') ? (polls.shift() ?? {}) : first));

    it('is done at once without an operation', async () => {
      const requests = answerWith({ status: 201 });

      await api.requestAndWait('PUT', '/x', '1');
      expect(requests).toHaveLength(2);
    });

    it('follows the operation with its parameters', async () => {
      const requests = answerWith(
        { status: 201, headers: { 'azure-asyncoperation': OPERATION } },
        { data: { status: 'InProgress' } },
        { data: { status: 'Succeeded' } },
      );

      await api.requestAndWait('PUT', '/x', '1');
      expect(requests).toHaveLength(4);
      expect(requests[3]).toMatchObject({ method: 'GET', config: { params: { 'api-version': '1' } } });
    });

    it.each([
      [{ code: 'AllocationFailed', message: 'full' }, 'capacity', 'full'],
      [{ code: 'Other', message: 'line\none' }, 'failed', 'line one'],
      [undefined, 'failed', 'Failed'],
    ])('reports the failed operation %j', async (error, code, text) => {
      answerWith(
        { status: 202, headers: { 'azure-asyncoperation': OPERATION } },
        { data: { status: 'Failed', error } },
      );
      await expect(api.requestAndWait('PUT', '/x', '1')).rejects.toMatchObject({
        code,
        message: `Azure request failed: ${text}`,
      });
    });

    it('follows the address of an accepted request until it is no longer running', async () => {
      const requests = answerWith({ status: 202, headers: { location: OPERATION } }, { status: 202 }, { status: 200 });

      await api.requestAndWait('DELETE', '/x', '1');
      expect(requests).toHaveLength(4);
    });

    it('does not follow the address of a request that is already done', async () => {
      const requests = answerWith({ status: 201, headers: { location: OPERATION } });

      await api.requestAndWait('PUT', '/x', '1');
      expect(requests).toHaveLength(2);
    });

    it('gives up after the time limit', async () => {
      fakeAzure(() => ({ status: 202, headers: { location: OPERATION } }));
      await expect(api.requestAndWait('DELETE', '/x', '1', undefined, 5)).rejects.toMatchObject({ code: 'timeout' });
    });

    it('waits at least as long as Azure asks for', async () => {
      const timer = jest.spyOn(global, 'setTimeout').mockImplementation(((done: () => void) => done()) as never);

      answerWith(
        { status: 202, headers: { 'azure-asyncoperation': OPERATION, 'retry-after': '7' } },
        { data: { status: 'Succeeded' } },
      );
      await api.requestAndWait('PUT', '/x', '1');
      expect(timer.mock.calls.map(([, ms]) => ms)).toEqual([6999]);
    });
  });
});
