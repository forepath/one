import { conn, json } from '../testing/jenkins.testing';

import { JenkinsClient } from './jenkins.client';

describe('JenkinsClient', () => {
  const client = new JenkinsClient();

  afterEach(() => jest.restoreAllMocks());

  it('signs in with user name and token, and keeps other headers', async () => {
    const fetchMock = jest.spyOn(global, 'fetch').mockResolvedValue(json({ id: 1 }));
    const Authorization = `Basic ${Buffer.from('deployer:jenkins-api-token-secret').toString('base64')}`;

    await expect(client.getJson(conn({ baseUrl: 'https://ci.example.com/' }), 'load job', '/x')).resolves.toEqual({
      id: 1,
    });
    await client.send(conn(), 'trigger build', '/y', { method: 'POST', headers: { 'Content-Type': 'text/plain' } });

    expect(fetchMock.mock.calls[0][0]).toBe('https://ci.example.com/x');
    expect(fetchMock.mock.calls[1][1]).toMatchObject({
      method: 'POST',
      headers: { Authorization, 'Content-Type': 'text/plain' },
    });
  });

  it('needs an address and credentials', async () => {
    await expect(client.getJson(conn({ baseUrl: null }), 'load job', '/x')).rejects.toThrow(
      'Jenkins connection requires a base URL',
    );
    await expect(client.getJson(conn({ username: null }), 'load job', '/x')).rejects.toThrow(
      'Jenkins connection requires a username and an API token',
    );
  });
});
