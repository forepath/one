import { BadGatewayException, GatewayTimeoutException, NotFoundException } from '@nestjs/common';

import { deploymentFetch, deploymentRequest, deploymentRequestJson } from './deployment-http.utils';

const ctx = { providerLabel: 'GitHub', action: 'list repositories', secrets: ['super-secret-token'] };

describe('deployment-http.utils', () => {
  afterEach(() => jest.restoreAllMocks());

  it('throws mapped errors for non-2xx responses and parses JSON', async () => {
    const fetchMock = jest
      .spyOn(global, 'fetch')
      .mockResolvedValueOnce(new Response('{"a":1}', { status: 200 }))
      .mockResolvedValueOnce(new Response('{"message":"missing"}', { status: 404 }))
      .mockResolvedValueOnce(new Response(null, { status: 302, headers: { location: '/x' } }));

    await expect(deploymentRequestJson('https://h/x', {}, ctx)).resolves.toEqual({ a: 1 });
    await expect(deploymentRequest('https://h/x', {}, ctx)).rejects.toBeInstanceOf(NotFoundException);
    await expect(deploymentRequest('https://h/x', { redirect: 'manual' }, ctx)).resolves.toBeInstanceOf(Response);
    expect(fetchMock.mock.calls[0][1]?.signal).toBeDefined();
  });

  it('maps aborts to gateway timeouts and network errors to bad gateway', async () => {
    jest.spyOn(global, 'fetch').mockImplementation(
      (_url, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () =>
            reject(Object.assign(new Error('aborted'), { name: 'AbortError' })),
          );
        }),
    );

    await expect(deploymentFetch('https://h', { timeoutMs: 5 }, ctx)).rejects.toBeInstanceOf(GatewayTimeoutException);

    jest.spyOn(global, 'fetch').mockRejectedValue(new Error('getaddrinfo super-secret-token'));

    const err = await deploymentFetch('https://h', {}, ctx).catch((e: Error) => e);

    expect(err).toBeInstanceOf(BadGatewayException);
    expect((err as Error).message).not.toContain('super-secret-token');
  });

  describe('outbound SSRF policy', () => {
    const originalAllowlist = process.env.INTEGRATION_ALLOWED_INTERNAL_HOSTS;

    afterEach(() => {
      if (originalAllowlist === undefined) {
        delete process.env.INTEGRATION_ALLOWED_INTERNAL_HOSTS;
      } else {
        process.env.INTEGRATION_ALLOWED_INTERNAL_HOSTS = originalAllowlist;
      }
    });

    it('rejects private and loopback targets unless the host is allowlisted', async () => {
      const fetchMock = jest.spyOn(global, 'fetch').mockResolvedValue(new Response('{}', { status: 200 }));

      delete process.env.INTEGRATION_ALLOWED_INTERNAL_HOSTS;

      for (const url of ['http://127.0.0.1:8080/api', 'http://169.254.169.254/latest', 'https://jenkins.local/x']) {
        await expect(deploymentFetch(url, {}, ctx)).rejects.toBeInstanceOf(BadGatewayException);
      }

      expect(fetchMock).not.toHaveBeenCalled();

      process.env.INTEGRATION_ALLOWED_INTERNAL_HOSTS = 'jenkins.local';

      await expect(deploymentFetch('https://jenkins.local/x', {}, ctx)).resolves.toBeInstanceOf(Response);
    });

    it('never follows redirects implicitly and treats them as errors in deploymentRequest', async () => {
      const fetchMock = jest
        .spyOn(global, 'fetch')
        .mockResolvedValue(new Response(null, { status: 302, headers: { location: 'http://127.0.0.1/' } }));

      await expect(deploymentRequest('https://h/x', {}, ctx)).rejects.toBeInstanceOf(BadGatewayException);
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(fetchMock.mock.calls[0][1]?.redirect).toBe('manual');
    });

    it('follows opted-in redirects with validation and drops credentials across origins', async () => {
      const fetchMock = jest
        .spyOn(global, 'fetch')
        .mockResolvedValueOnce(
          new Response(null, { status: 302, headers: { location: 'https://blob.example.net/log?sig=x' } }),
        )
        .mockResolvedValueOnce(new Response('log', { status: 200 }));
      const res = await deploymentFetch(
        'https://api.github.com/logs',
        { headers: { Authorization: 'Bearer abcdefgh' }, followRedirects: true },
        ctx,
      );

      expect(res.status).toBe(200);
      expect(fetchMock.mock.calls[1][0]).toBe('https://blob.example.net/log?sig=x');
      expect(new Headers(fetchMock.mock.calls[1][1]?.headers).get('authorization')).toBeNull();
    });

    it('rejects opted-in redirects to private targets', async () => {
      jest
        .spyOn(global, 'fetch')
        .mockResolvedValueOnce(new Response(null, { status: 302, headers: { location: 'http://10.0.0.5/' } }));

      await expect(
        deploymentFetch('https://api.github.com/logs', { followRedirects: true }, ctx),
      ).rejects.toBeInstanceOf(BadGatewayException);
    });
  });
});
