import {
  ClientAgentCredentialEntity,
  ClientAgentCredentialsRepository,
  ClientAgentCredentialsService,
  ClientEntity,
  ClientUserEntity,
  ClientUsersRepository,
  ClientUsersService,
  OidcClientCredentialsService,
  RevokedUserTokenEntity,
  RevokedUserTokensRepository,
  SocketAuthService,
  UserEntity,
  UserPersonalAccessTokenEntity,
  UsersRepository,
} from '@forepath/identity/backend';

import type { ModuleParts } from '../../types/module-parts.types';

/** What the area `identity` adds to the module. */
export const IDENTITY_PARTS: ModuleParts = {
  entities: [
    ClientEntity,
    ClientAgentCredentialEntity,
    ClientUserEntity,
    UserEntity,
    RevokedUserTokenEntity,
    UserPersonalAccessTokenEntity,
  ],
  providers: [
    ClientUsersRepository,
    ClientUsersService,
    UsersRepository,
    RevokedUserTokensRepository,
    OidcClientCredentialsService,
    ClientAgentCredentialsRepository,
    ClientAgentCredentialsService,
    SocketAuthService,
  ],
  exports: [
    ClientUsersRepository,
    UsersRepository,
    ClientUsersService,
    OidcClientCredentialsService,
    ClientAgentCredentialsRepository,
    ClientAgentCredentialsService,
  ],
};
