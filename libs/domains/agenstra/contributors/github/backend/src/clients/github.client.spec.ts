import { BadRequestException } from '@nestjs/common';

import { appConnection, json, tokenConnection } from '../testing/github.testing';

import { GitHubClient } from './github.client';

describe('GitHubClient', () => {
  const inAnHour = (): string => new Date(Date.now() + 3_600_000).toISOString();
  let client: GitHubClient;
  let fetchMock: jest.SpyInstance;

  beforeEach(() => {
    client = new GitHubClient();
    fetchMock = jest.spyOn(global, 'fetch');
  });

  afterEach(() => jest.restoreAllMocks());

  it('gets a new installation token after GitHub has refused the old one', async () => {
    fetchMock
      .mockResolvedValueOnce(json({ token: 'ghs_first', expires_at: inAnHour() }, 201))
      .mockResolvedValueOnce(json({ message: 'Bad credentials' }, 401))
      .mockResolvedValueOnce(json({ token: 'ghs_second', expires_at: inAnHour() }, 201))
      .mockResolvedValueOnce(json({ id: 1 }));

    await expect(client.getJson(appConnection(), 'load run', '/x')).rejects.toThrow('authentication failed');
    await expect(client.getJson(appConnection(), 'load run', '/x')).resolves.toEqual({ id: 1 });
    expect(fetchMock.mock.calls[3][1].headers.Authorization).toBe('Bearer ghs_second');
  });

  it('refuses connections without credentials', async () => {
    await expect(client.headersOf(tokenConnection({ secrets: {} }))).rejects.toThrow(BadRequestException);
    await expect(client.headersOf({ ...appConnection(), appId: null })).rejects.toThrow(
      'GitHub App connection requires appId, installationId and privateKey',
    );
  });

  it('keeps all secrets out of messages', () => {
    expect(client.contextOf(tokenConnection(), 'list runs')).toMatchObject({
      providerLabel: 'GitHub',
      action: 'list runs',
      secrets: ['ghp_secrettokenvalue123', undefined, undefined],
    });
  });
});
