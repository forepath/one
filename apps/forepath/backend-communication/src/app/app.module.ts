import { CommunicationModule, createCaptchaRejectedException, ForepathOtelModule } from '@forepath/forepath/backend';
import { CountingThrottlerGuard, getRateLimitConfig } from '@forepath/identity/backend/util-auth/core';
import { MonitoringModule } from '@forepath/shared/backend/feature-monitoring';
import { AccessCheckModule } from '@forepath/shared/backend/util-access';
import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerModule } from '@nestjs/throttler';
import { TurnstileModule } from 'nest-cloudflare-turnstile';

@Module({
  imports: [
    AccessCheckModule,
    ThrottlerModule.forRoot(getRateLimitConfig()),
    TurnstileModule.forRoot({
      secretKey: process.env.CLOUDFLARE_TURNSTILE_SECRET_KEY ?? '',
      tokenResponse: (req) => req.body?.turnstileToken,
      skipIf: process.env.NODE_ENV !== 'production',
      exceptionFactory: (reason, _details, context) => createCaptchaRejectedException(reason, context),
    }),
    MonitoringModule,
    ForepathOtelModule,
    CommunicationModule,
  ],
  providers: [{ provide: APP_GUARD, useClass: CountingThrottlerGuard }],
})
export class AppModule {}
