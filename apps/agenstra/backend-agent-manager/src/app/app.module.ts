import {
  AGENSTRA_MANAGER_APPLICATION,
  AgenstraOtelModule,
  AgentPlatformModule,
  AgentsModule,
} from '@forepath/agenstra/backend/feature-agent-manager';
import {
  CountingThrottlerGuard,
  getAuthenticationMethod,
  getHybridAuthGuards,
  getRateLimitConfig,
  OidcModule,
} from '@forepath/identity/backend';
import { MonitoringModule } from '@forepath/shared/backend';
import { AccessCheckModule } from '@forepath/shared/backend/util-access';
import { type RegistrationSet, RegistrationsModule } from '@forepath/shared/backend/util-contributors';
import { VersionsModule } from '@forepath/shared/backend/util-versions';
import { type DynamicModule, Module, type Type } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerModule } from '@nestjs/throttler';
import { TypeOrmModule } from '@nestjs/typeorm';

import { createRegistrations } from '../registrations';
import { typeormConfig } from '../typeorm.config';

const authMethod = getAuthenticationMethod();

// The agent-manager has no users table / console: only service authentication is supported.
// Anything else would leave the API without an authenticating guard, so refuse to start.
if (authMethod !== 'api-key' && authMethod !== 'oidc' && authMethod !== 'mtls') {
  throw new Error(
    `AUTHENTICATION_METHOD=${authMethod} is not supported by the agent-manager. Use api-key (STATIC_API_KEY), oidc (OIDC_* settings) or mtls (MTLS_CA_CERT).`,
  );
}

@Module({
  imports: [
    AccessCheckModule,
    VersionsModule,
    ThrottlerModule.forRoot(getRateLimitConfig()),
    ...(authMethod === 'oidc' ? [OidcModule] : []),
    AgentsModule,
    AgenstraOtelModule,
    MonitoringModule,
  ],
  providers: [
    // api-key: static API key guard; mtls: client certificate guard; oidc: API key guard (pass-through) + OIDC guard
    ...getHybridAuthGuards(),
    // Apply rate limiting globally to all routes (rejections counted as rate_limit.rejected_total)
    {
      provide: APP_GUARD,
      useClass: CountingThrottlerGuard,
    },
  ],
})
export class AppModule {
  /** `registrations` are the checked areas and contributors of the application. */
  static register(registrations: RegistrationSet = createRegistrations()): DynamicModule {
    // Tables of packages are only known after the packages were loaded
    const entities = [...new Set([...(typeormConfig.entities as Type<unknown>[]), ...registrations.entities])];

    return {
      module: AppModule,
      imports: [
        TypeOrmModule.forRoot({ ...typeormConfig, entities }),
        RegistrationsModule.forRoot(AGENSTRA_MANAGER_APPLICATION, registrations, [AgentPlatformModule]),
      ],
    };
  }
}
