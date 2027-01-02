import {
  BILLING_MCP_OPTIONS,
  BillingIdentityNotificationBridgeModule,
  BillingModule,
  billingPatScopes,
  DecabillOtelModule,
  type RegisteredContributorNestModule,
} from '@forepath/decabill/backend';
import {
  BullBoardSkippingThrottlerGuard,
  getAuthenticationMethod,
  getIdentityAuthGuards,
  getRateLimitConfig,
} from '@forepath/identity/backend';
import { McpModule } from '@forepath/identity/backend/feature-mcp';
import { getTypeOrmOptionsForQueueRole, MonitoringModule } from '@forepath/shared/backend';
import { AccessCheckModule } from '@forepath/shared/backend/util-access';
import { VersionsModule } from '@forepath/shared/backend/util-versions';
import { DynamicModule, Module, type Type } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerModule } from '@nestjs/throttler';
import { TypeOrmModule } from '@nestjs/typeorm';

import { BillingQueueModule } from '../queue/billing-queue.module';
import { createRegistrations } from '../registrations';
import {
  createBillingOidcAuthModule,
  createBillingSamlAuthModule,
  createBillingUsersAuthModule,
} from '../sign-in/sign-in.modules';
import { typeormConfig } from '../typeorm.config';

const authMethod = getAuthenticationMethod();

@Module({})
export class AppModule {
  static register(extra: RegisteredContributorNestModule[] = [], registrations = createRegistrations()): DynamicModule {
    const billing = BillingModule.withContributors(extra, registrations);
    const scopes = billingPatScopes(registrations);
    const options = getTypeOrmOptionsForQueueRole(typeormConfig);
    // Tables of packages are only known after the packages were loaded
    const entities = [...new Set([...(options.entities as Type<unknown>[]), ...registrations.entities])];

    return {
      module: AppModule,
      imports: [
        TypeOrmModule.forRoot({ ...options, entities }),
        BillingQueueModule.register(registrations),
        AccessCheckModule,
        VersionsModule,
        ThrottlerModule.forRoot(getRateLimitConfig()),
        billing,
        BillingIdentityNotificationBridgeModule,
        ...(authMethod === 'oidc' ? [createBillingOidcAuthModule(scopes)] : []),
        ...(authMethod === 'saml' ? [createBillingSamlAuthModule(scopes)] : []),
        ...(authMethod === 'users' ? [createBillingUsersAuthModule(scopes)] : []),
        DecabillOtelModule,
        MonitoringModule,
        McpModule.register(BILLING_MCP_OPTIONS),
      ],
      providers: [
        ...getIdentityAuthGuards(),
        {
          provide: APP_GUARD,
          useClass: BullBoardSkippingThrottlerGuard,
        },
      ],
    };
  }
}
