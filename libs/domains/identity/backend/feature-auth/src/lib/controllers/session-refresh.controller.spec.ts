import 'reflect-metadata';

import { IS_PUBLIC_KEY, UserRole } from '@forepath/identity/backend';
import { REFRESH_COOKIE_NAME } from '@forepath/shared/shared/util-security';
import { ForbiddenException, UnauthorizedException } from '@nestjs/common';

import { SessionRefreshController } from './session-refresh.controller';

describe('SessionRefreshController', () => {
  const originalCors = process.env.CORS_ORIGIN;
  const userSessionService = { refresh: jest.fn(), verifyCsrfToken: jest.fn() };
  const tokens = {
    accessToken: 'access',
    expiresIn: 900,
    csrfToken: 'csrf-next',
    sessionId: 'sid-1',
    refreshToken: 'fp_rs_next',
    refreshExpiresIn: 100,
  };
  const user = { id: 'user-1', email: 'user@example.com', role: UserRole.USER };
  let controller: SessionRefreshController;

  function response() {
    const headers = new Map<string, unknown>();

    return {
      getHeader: (name: string) => headers.get(name.toLowerCase()),
      setHeader: (name: string, value: unknown) => headers.set(name.toLowerCase(), value),
      cookies: () => (headers.get('set-cookie') as string[] | undefined) ?? [],
    };
  }

  function cookieRequest(headers: Record<string, string> = {}) {
    return {
      headers: {
        cookie: `${REFRESH_COOKIE_NAME}=fp_rs_current`,
        origin: 'https://console.example.com',
        'x-csrf-token': 'csrf-current',
        ...headers,
      },
      secure: true,
      protocol: 'https',
      hostname: 'api.example.com',
    };
  }

  beforeEach(() => {
    jest.clearAllMocks();
    process.env.CORS_ORIGIN = 'https://console.example.com';
    userSessionService.refresh.mockImplementation(
      async (_token: string, options: { assertCsrf?: (id: string) => void }) => {
        options.assertCsrf?.('sid-1');

        return { tokens, user };
      },
    );
    userSessionService.verifyCsrfToken.mockReturnValue(true);
    controller = new SessionRefreshController(userSessionService as never);
  });

  afterAll(() => {
    if (originalCors === undefined) {
      delete process.env.CORS_ORIGIN;
    } else {
      process.env.CORS_ORIGIN = originalCors;
    }
  });

  it('is public', () => {
    expect(Reflect.getMetadata(IS_PUBLIC_KEY, SessionRefreshController.prototype.refresh)).toBe(true);
  });

  it('rotates the cookie session after origin and CSRF checks', async () => {
    const res = response();
    const body = await controller.refresh({}, cookieRequest() as never, res as never);

    expect(userSessionService.refresh).toHaveBeenCalledWith('fp_rs_current', { assertCsrf: expect.any(Function) });
    expect(userSessionService.verifyCsrfToken).toHaveBeenCalledWith('sid-1', 'csrf-current');
    expect(body).toEqual({ user, access_token: 'access', expires_in: 900, csrf_token: 'csrf-next' });
    expect(res.cookies()[0]).toContain(`${REFRESH_COOKIE_NAME}=fp_rs_next`);
  });

  it('refuses cookie refreshes without an allowed Origin (403 CSRF_INVALID)', async () => {
    for (const origin of ['', 'https://evil.example']) {
      await expect(
        controller.refresh({}, cookieRequest({ origin }) as never, response() as never),
      ).rejects.toMatchObject({
        response: expect.objectContaining({ code: 'CSRF_INVALID' }),
      });
    }

    expect(userSessionService.refresh).not.toHaveBeenCalled();
  });

  it('refuses cookie refreshes with a wrong CSRF token', async () => {
    userSessionService.verifyCsrfToken.mockReturnValue(false);

    await expect(controller.refresh({}, cookieRequest() as never, response() as never)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it('uses the body token with X-Session-Transport: body (no CSRF, no cookie)', async () => {
    const res = response();
    const body = await controller.refresh(
      { refresh_token: 'fp_rs_desktop' },
      {
        headers: { 'x-session-transport': 'body' },
        secure: true,
        protocol: 'https',
        hostname: 'api.example.com',
      } as never,
      res as never,
    );

    expect(userSessionService.refresh).toHaveBeenCalledWith('fp_rs_desktop', { assertCsrf: undefined });
    expect(body).toEqual(expect.objectContaining({ refresh_token: 'fp_rs_next', refresh_expires_in: 100 }));
    expect(res.cookies()).toHaveLength(0);
  });

  it('ignores a body token without the body transport header', async () => {
    await expect(
      controller.refresh(
        { refresh_token: 'fp_rs_desktop' },
        { headers: {}, secure: true, protocol: 'https', hostname: 'api.example.com' } as never,
        response() as never,
      ),
    ).rejects.toMatchObject({ response: expect.objectContaining({ code: 'SESSION_REFRESH_INVALID' }) });
  });

  it('clears the cookie when the session is invalid', async () => {
    userSessionService.refresh.mockRejectedValue(new UnauthorizedException({ code: 'SESSION_REFRESH_INVALID' }));

    const res = response();

    await expect(controller.refresh({}, cookieRequest() as never, res as never)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    expect(res.cookies()[0]).toContain('Max-Age=0');
  });
});
