import {
  IdentityRefreshSessionEntity,
  RevokedUserTokenEntity,
  UserAuthAttemptEntity,
  UserEntity,
  UserPersonalAccessTokenEntity,
  UserBackupCodeEntity,
  UserWebAuthnCredentialEntity,
} from '@forepath/identity/backend';
import { DynamicModule, Module, type Provider } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { TypeOrmModule } from '@nestjs/typeorm';

import { AuthController } from '../controllers/auth.controller';
import { SessionRefreshController } from '../controllers/session-refresh.controller';
import { UsersController } from '../controllers/users.controller';
import { PatScopesGuard } from '../guards/pat-scopes.guard';
import { UsersAuthGuard } from '../guards/users-auth.guard';
import { UsersRolesGuard } from '../guards/users-roles.guard';
import { buildAppJwtModuleOptions } from '../utils/session-config.util';

import { PatAuthModule, type PatAuthModuleOptions } from './pat-auth.module';

export type UsersAuthModuleOptions = PatAuthModuleOptions;

/**
 * Module for "users" authentication method.
 * Provides JWT-based auth with user registration, email confirmation, password reset, and PATs.
 * Console sessions: 15-minute access JWTs plus rotating refresh sessions (`POST /auth/refresh`).
 * Only load this module when AUTHENTICATION_METHOD=users.
 *
 * ```ts
 * UsersAuthModule.register({ patScopeCatalog: AGENSTRA_PAT_SCOPES })
 * ```
 */
@Module({})
export class UsersAuthModule {
  static register(options: UsersAuthModuleOptions): DynamicModule {
    const providers: Provider[] = [
      UsersAuthGuard,
      UsersRolesGuard,
      PatScopesGuard,
      { provide: APP_GUARD, useClass: UsersAuthGuard },
      { provide: APP_GUARD, useClass: UsersRolesGuard },
      { provide: APP_GUARD, useClass: PatScopesGuard },
    ];

    return {
      module: UsersAuthModule,
      imports: [
        PatAuthModule.register(options),
        TypeOrmModule.forFeature([
          UserEntity,
          RevokedUserTokenEntity,
          UserPersonalAccessTokenEntity,
          IdentityRefreshSessionEntity,
          UserAuthAttemptEntity,
          UserWebAuthnCredentialEntity,
          UserBackupCodeEntity,
        ]),
        JwtModule.register(buildAppJwtModuleOptions('users', options.jwtAudience)),
      ],
      controllers: [AuthController, SessionRefreshController, UsersController],
      providers,
      exports: [PatAuthModule],
    };
  }
}
