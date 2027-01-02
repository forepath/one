import {
  AGENSTRA_CONTROLLER_APPLICATION,
  AGENSTRA_MCP_OPTIONS,
  AgenstraOtelModule,
  ClientsModule,
  ContextImportModule,
  ContributorPlatformModule,
  ControllerSettingsModule,
  IdentityEmailBridgeModule,
  IdentityNotificationBridgeModule,
  IdentityStatisticsBridgeModule,
  AGENSTRA_PAT_SCOPES,
  AGENSTRA_RAW_PAT_BEARER_PATHS,
} from '@forepath/agenstra/backend/feature-agent-controller';
import {
  BullBoardSkippingThrottlerGuard,
  getAuthenticationMethod,
  getIdentityAuthGuards,
  getRateLimitConfig,
  OidcAuthModule,
  SamlAuthModule,
  UsersAuthModule,
} from '@forepath/identity/backend';
import { McpModule } from '@forepath/identity/backend/feature-mcp';
import { MonitoringModule } from '@forepath/shared/backend';
import { getTypeOrmOptionsForQueueRole } from '@forepath/shared/backend';
import { AccessCheckModule } from '@forepath/shared/backend/util-access';
import { type RegistrationSet, RegistrationsModule } from '@forepath/shared/backend/util-contributors';
import { RedisCacheModule } from '@forepath/shared/backend/util-redis-cache';
import { VersionsModule } from '@forepath/shared/backend/util-versions';
import { type DynamicModule, Module, type Type } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerModule } from '@nestjs/throttler';
import { TypeOrmModule } from '@nestjs/typeorm';

import { ControllerQueueModule } from '../queue/controller-queue.module';
import { createRegistrations } from '../registrations';
import { typeormConfig } from '../typeorm.config';

const authMethod = getAuthenticationMethod();
// Raw `fp_pat_…` bearers are accepted on the OpenAI-compatible routes only (static-key SDKs).
// `jwtAudience` pins app-signed JWTs to this product, so tokens of another product sharing JWT_SECRET are refused.
const patAuthOptions = {
  patScopeCatalog: AGENSTRA_PAT_SCOPES,
  rawPatBearerPaths: AGENSTRA_RAW_PAT_BEARER_PATHS,
  jwtAudience: 'agenstra',
};

@Module({
  imports: [
    ControllerQueueModule,
    AccessCheckModule,
    VersionsModule,
    ThrottlerModule.forRoot(getRateLimitConfig()),
    ...(authMethod === 'oidc' ? [OidcAuthModule.register(patAuthOptions)] : []),
    ...(authMethod === 'saml' ? [SamlAuthModule.register(patAuthOptions)] : []),
    ...(authMethod === 'users' ? [UsersAuthModule.register(patAuthOptions)] : []),
    ClientsModule,
    ControllerSettingsModule,
    IdentityStatisticsBridgeModule,
    IdentityNotificationBridgeModule,
    IdentityEmailBridgeModule,
    AgenstraOtelModule,
    MonitoringModule,
    McpModule.register(AGENSTRA_MCP_OPTIONS),
  ],
  providers: [
    ...getIdentityAuthGuards(),
    {
      provide: APP_GUARD,
      useClass: BullBoardSkippingThrottlerGuard,
    },
  ],
})
export class AppModule {
  /** `registrations` are the checked areas and contributors of the application. */
  static register(registrations: RegistrationSet = createRegistrations()): DynamicModule {
    const options = getTypeOrmOptionsForQueueRole(typeormConfig);
    // Tables of packages are only known after the packages were loaded
    const entities = [...new Set([...(options.entities as Type<unknown>[]), ...registrations.entities])];

    return {
      module: AppModule,
      imports: [
        TypeOrmModule.forRoot({ ...options, entities }),
        RegistrationsModule.forRoot(AGENSTRA_CONTROLLER_APPLICATION, registrations, [
          ClientsModule,
          ContextImportModule,
          ContributorPlatformModule,
          RedisCacheModule,
        ]),
      ],
    };
  }
}
