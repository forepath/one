import {
  getAuthenticationMethod,
  getHttpRequestPath,
  isBullBoardRequestPath,
  IS_PUBLIC_KEY,
} from '@forepath/identity/backend';
import { DEFAULT_TENANT, getTenantId, getTenantIdOrDefault } from '@forepath/shared/backend';
import { CanActivate, ExecutionContext, Injectable, Optional, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { Request } from 'express';

import { RevokedUserTokensRepository } from '../repositories/revoked-user-tokens.repository';
import { UsersRepository } from '../repositories/users.repository';
import { IdentityAppAuthorizationService } from '../services/identity-app-authorization.service';
import { PersonalAccessTokenService } from '../services/personal-access-token.service';
import { UserSessionService } from '../services/user-session.service';
import { resolveMachineJwtSession } from '../utils/machine-jwt-session.util';
import {
  assertUsersJwtSessionValid,
  isInteractiveAmrAllowedForMethod,
  UsersJwtSessionPayload,
} from '../utils/users-jwt-session.util';

export type UsersJwtPayload = UsersJwtSessionPayload;

export interface AuthenticatedUsersRequestUser {
  id: string;
  email: string;
  roles: string[];
  amr?: string[];
  scopes?: string[];
  patId?: string;
  /** Set for app access tokens (`amr` includes `app`). */
  appId?: string;
  appSessionId?: string;
  jti?: string;
  exp?: number;
  /** Refresh session id of an interactive access token (`users` / `saml` mode). */
  sid?: string;
}

@Injectable()
export class UsersAuthGuard implements CanActivate {
  constructor(
    private readonly jwtService: JwtService,
    private readonly reflector: Reflector,
    private readonly usersRepository: UsersRepository,
    private readonly revokedUserTokensRepository: RevokedUserTokensRepository,
    private readonly personalAccessTokenService: PersonalAccessTokenService,
    private readonly appAuthorizationService: IdentityAppAuthorizationService,
    /** Live revocation check of the `sid` session behind interactive access tokens. */
    @Optional() private readonly userSessionService?: UserSessionService | null,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (isPublic) {
      return true;
    }

    // Bull Board uses HTTP Basic auth (QUEUE_BULL_BOARD_*), not JWT
    if (isBullBoardRequestPath(getHttpRequestPath(context))) {
      return true;
    }

    const authMethod = getAuthenticationMethod();
    const request = context.switchToHttp().getRequest<
      Request & {
        tenantId?: string;
        patAuthenticated?: boolean;
        apiKeyAuthenticated?: boolean;
        user?: AuthenticatedUsersRequestUser | { id?: string };
      }
    >();

    // OIDC: global guards authenticate (OidcAuthGuard + ExternalIdentityAuthGuard, or PatBearerAuthGuard).
    // When this guard is used at controller level (e.g. PAT CRUD), require a resolved local user id.
    if (authMethod === 'oidc') {
      if (request.patAuthenticated || request.user?.id) {
        return true;
      }

      throw new UnauthorizedException('Missing or invalid authorization token');
    }

    // users / saml: interactive sessions are app-signed JWTs (password login or SAML assertion exchange).
    if (authMethod !== 'users' && authMethod !== 'saml') {
      return true;
    }

    // Pass through when user is already set (e.g. by API key or other auth)
    if (request.user) {
      return true;
    }

    const token = this.extractTokenFromHeader(request);

    if (!token) {
      throw new UnauthorizedException('Missing or invalid authorization token');
    }

    try {
      const payload = await this.jwtService.verifyAsync<UsersJwtSessionPayload>(token);
      const user = await this.usersRepository.findById(payload.sub);

      if (!user) {
        throw new UnauthorizedException('Session is no longer valid.');
      }

      if (user.lockedAt) {
        throw new UnauthorizedException('This account is locked. Please contact an administrator.');
      }

      const requestTenantId = request.tenantId ?? getTenantId() ?? getTenantIdOrDefault();
      const userTenantId = user.tenantId?.trim() || DEFAULT_TENANT;

      if (userTenantId !== requestTenantId) {
        throw new UnauthorizedException('Session is no longer valid.');
      }

      await assertUsersJwtSessionValid(payload, user, this.revokedUserTokensRepository);

      const amr = payload.amr ?? ['pwd'];
      let scopes = payload.scopes;
      const isMachine = amr.includes('app') || amr.includes('pat');

      if (!isMachine && !isInteractiveAmrAllowedForMethod(amr, authMethod)) {
        throw new UnauthorizedException('Session is no longer valid.');
      }

      // Logout / revocation ends the access token before it expires (cached in-process for a few seconds).
      if (!isMachine && payload.sid && this.userSessionService) {
        await this.userSessionService.assertSessionActive(payload.sid, payload.sub);
      }

      if (amr.includes('app') || amr.includes('pat')) {
        // Machine JWT (PAT or app access token): live session check; scopes re-capped to the live grant and role.
        scopes = (
          await resolveMachineJwtSession(payload, {
            personalAccessTokenService: this.personalAccessTokenService,
            appAuthorizationService: this.appAuthorizationService,
          })
        ).scopes;
      }

      request.user = {
        id: payload.sub,
        // Always use live DB role so demotion takes effect without waiting for JWT expiry.
        email: user.email,
        roles: [user.role],
        amr,
        scopes,
        patId: payload.patId,
        appId: amr.includes('app') ? payload.appId : undefined,
        appSessionId: amr.includes('app') ? payload.appSessionId : undefined,
        jti: payload.jti,
        exp: typeof payload.exp === 'number' ? payload.exp : undefined,
        sid: isMachine ? undefined : payload.sid,
      } satisfies AuthenticatedUsersRequestUser;

      return true;
    } catch (error) {
      if (error instanceof UnauthorizedException) {
        throw error;
      }

      throw new UnauthorizedException('Invalid or expired token');
    }
  }

  private extractTokenFromHeader(request: Request): string | undefined {
    const [type, token] = request.headers.authorization?.split(' ') ?? [];

    return type === 'Bearer' ? token : undefined;
  }
}
