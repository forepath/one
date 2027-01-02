import { Public } from '@forepath/identity/backend';
import { checkTrustedBrowserRequest } from '@forepath/shared/backend/util-security';
import { CSRF_INVALID_CODE, SESSION_REFRESH_INVALID_CODE } from '@forepath/shared/shared/util-security';
import {
  Body,
  Controller,
  ForbiddenException,
  HttpCode,
  HttpStatus,
  Logger,
  Post,
  Req,
  Res,
  UnauthorizedException,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Request, Response } from 'express';

import { RefreshSessionDto } from '../dto/auth/refresh-session.dto';
import { UserSessionService } from '../services/user-session.service';
import {
  applySessionTransport,
  clearRefreshCookie,
  readCsrfHeader,
  readRefreshTokenCookie,
  wantsBodySessionTransport,
} from '../utils/session-transport.util';

/** Generous enough for several tabs refreshing every few minutes, strict enough against token guessing. */
const SESSION_REFRESH_THROTTLE = { default: { limit: 30, ttl: 60_000 } };

function csrfInvalid(): never {
  throw new ForbiddenException({ message: 'Invalid or missing CSRF token.', code: CSRF_INVALID_CODE });
}

/**
 * `POST /auth/refresh` (users and saml mode): rotates the refresh token and issues a new access token.
 *
 * - Cookie transport (browsers): the refresh token comes from the `HttpOnly` cookie; the request must carry an allowed
 *   `Origin` and the CSRF token of the session in `X-CSRF-Token` (403 `CSRF_INVALID` otherwise).
 * - Body transport (`X-Session-Transport: body`, desktop apps): `{ "refresh_token": "…" }`; no cookie is read or set.
 */
@Controller('auth')
export class SessionRefreshController {
  private readonly logger = new Logger(SessionRefreshController.name);

  constructor(private readonly userSessionService: UserSessionService) {}

  @Public({ reason: 'The access token may already have ended', protectedBy: 'refresh token, used once' })
  @Throttle(SESSION_REFRESH_THROTTLE)
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  async refresh(@Body() dto: RefreshSessionDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const bodyTransport = wantsBodySessionTransport(req);
    const token = bodyTransport ? dto?.refresh_token : readRefreshTokenCookie(req);

    if (!token) {
      throw new UnauthorizedException({
        message: 'Your session has ended. Please sign in again.',
        code: SESSION_REFRESH_INVALID_CODE,
      });
    }

    if (!bodyTransport) {
      // The cookie is an ambient credential: only trusted browser origins may use it (CSRF defence in depth).
      const rejection = checkTrustedBrowserRequest(req, { requireOrigin: true });

      if (rejection) {
        this.logger.warn(`Refusing cookie refresh: ${rejection}`);
        csrfInvalid();
      }
    }

    try {
      const { tokens, user } = await this.userSessionService.refresh(token, {
        assertCsrf: bodyTransport
          ? undefined
          : (sessionId) => {
              if (!this.userSessionService.verifyCsrfToken(sessionId, readCsrfHeader(req))) {
                csrfInvalid();
              }
            },
      });

      return applySessionTransport(req, res, tokens, { user: { id: user.id, email: user.email, role: user.role } });
    } catch (error) {
      if (error instanceof UnauthorizedException) {
        clearRefreshCookie(req, res);
      }

      throw error;
    }
  }
}
