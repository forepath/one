import { getUserFromRequest, UserRole, UsersRoles } from '@forepath/identity/backend';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Request } from 'express';

import { RequireInteractiveSession } from '../decorators/require-scopes.decorator';
import { CreatePersonalAccessTokenDto, UpdatePersonalAccessTokenDto } from '../dto/auth/personal-access-token.dto';
import { UsersAuthGuard, type AuthenticatedUsersRequestUser } from '../guards/users-auth.guard';
import { AuthService, toSecondFactorProof } from '../services/auth.service';
import { PersonalAccessTokenService } from '../services/personal-access-token.service';

interface RequestWithUser extends Request {
  user?: AuthenticatedUsersRequestUser;
}

/**
 * PAT lifecycle (list/create/update/revoke). Auth:
 * - users / saml mode: UsersAuthGuard (APP + controller) validates the app session JWT
 * - oidc mode: global OIDC/PAT chain authenticates; UsersAuthGuard requires a synced local `user.id`
 *
 * Admin list/revoke use `@UsersRoles` (roles always come from the local users table).
 *
 * Creating a token and widening its scopes require a step-up (see {@link AuthService.assertStepUp}): current password
 * plus second factor in users mode, a sign-in younger than 10 minutes in saml mode.
 */
@Controller()
@UseGuards(UsersAuthGuard)
export class PersonalAccessTokensController {
  constructor(
    private readonly patService: PersonalAccessTokenService,
    private readonly authService: AuthService,
  ) {}

  @RequireInteractiveSession()
  @Get('auth/token-scopes')
  async listScopes(@Req() req: RequestWithUser) {
    // Grant catalog must follow DB role (JWT role can lag demotion).
    return (await this.patService.getCatalogForUser(req.user!.id)).map((scope) => ({ scope }));
  }

  @RequireInteractiveSession()
  @Get('auth/tokens')
  async listOwn(@Req() req: RequestWithUser) {
    return (await this.patService.listForUser(req.user!.id)).map((item) => this.toResponse(item));
  }

  @RequireInteractiveSession()
  @Post('auth/tokens')
  async create(@Body() dto: CreatePersonalAccessTokenDto, @Req() req: RequestWithUser) {
    await this.authService.assertStepUp(
      { id: req.user!.id, sid: req.user!.sid },
      { currentPassword: dto.currentPassword, ...toSecondFactorProof(dto) },
    );

    const created = await this.patService.create(req.user!.id, {
      name: dto.name,
      scopes: dto.scopes,
      expiresAt: dto.expiresAt ? new Date(dto.expiresAt) : null,
    });

    return this.toResponse(created, created.token);
  }

  @RequireInteractiveSession()
  @Patch('auth/tokens/:id')
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdatePersonalAccessTokenDto,
    @Req() req: RequestWithUser,
  ) {
    const updated = await this.patService.update(
      req.user!.id,
      id,
      { name: dto.name, scopes: dto.scopes },
      {
        // Only adding scopes needs a step-up; renaming or narrowing does not.
        beforeScopeWidening: () =>
          this.authService.assertStepUp(
            { id: req.user!.id, sid: req.user!.sid },
            { currentPassword: dto.currentPassword, ...toSecondFactorProof(dto) },
          ),
      },
    );

    return this.toResponse(updated);
  }

  @RequireInteractiveSession()
  @Delete('auth/tokens/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async revokeOwn(@Param('id', ParseUUIDPipe) id: string, @Req() req: RequestWithUser) {
    await this.patService.revoke(req.user!.id, id);
  }

  @RequireInteractiveSession()
  @UsersRoles(UserRole.ADMIN, UserRole.MANAGER)
  @Get('users/:userId/tokens')
  async listForUser(@Param('userId', ParseUUIDPipe) userId: string, @Req() req: RequestWithUser) {
    return (await this.patService.listForUserAdmin(userId, this.actorRole(req))).map((item) => this.toResponse(item));
  }

  @RequireInteractiveSession()
  @UsersRoles(UserRole.ADMIN, UserRole.MANAGER)
  @Delete('users/:userId/tokens/:tokenId')
  @HttpCode(HttpStatus.NO_CONTENT)
  async revokeForUser(
    @Param('userId', ParseUUIDPipe) userId: string,
    @Param('tokenId', ParseUUIDPipe) tokenId: string,
    @Req() req: RequestWithUser,
  ) {
    await this.patService.revokeAsAdmin(userId, tokenId, this.actorRole(req));
  }

  /** Caller role for account-level checks (managers may only manage tokens of regular users). */
  private actorRole(req: RequestWithUser): UserRole {
    const userInfo = getUserFromRequest(req);

    return userInfo.isApiKeyAuth ? UserRole.ADMIN : (userInfo.userRole ?? UserRole.USER);
  }

  private toResponse(
    item: {
      id: string;
      name: string;
      tokenPrefix: string;
      scopes: string[];
      expiresAt: Date | null;
      revokedAt: Date | null;
      lastUsedAt: Date | null;
      createdAt: Date;
    },
    token?: string,
  ) {
    return {
      id: item.id,
      name: item.name,
      tokenPrefix: item.tokenPrefix,
      scopes: item.scopes,
      expiresAt: item.expiresAt?.toISOString() ?? null,
      revokedAt: item.revokedAt?.toISOString() ?? null,
      lastUsedAt: item.lastUsedAt?.toISOString() ?? null,
      createdAt: item.createdAt.toISOString(),
      ...(token ? { token } : {}),
    };
  }
}
