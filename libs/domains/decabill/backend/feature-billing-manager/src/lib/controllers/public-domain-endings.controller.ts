import { Public } from '@forepath/identity/backend';
import { Controller, Get, Header, Query } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';

import type { PublicDomainEndingDto } from '../dto/public-domain-endings.dto';
import { PublicDomainEndingsService } from '../services/public-domain-endings.service';

/** Unauthenticated: stricter per-client limit than the global one (the list prices every ending). */
export const PUBLIC_DOMAIN_ENDINGS_THROTTLE = { default: { limit: 30, ttl: 60_000 } };

/** Domain endings with their prices for websites. Read only; the availability of names is never checked here. */
@Controller('public/domain-endings')
@Public({ reason: 'The website shows the domain endings', protectedBy: 'only published plans, and request limit' })
@Throttle(PUBLIC_DOMAIN_ENDINGS_THROTTLE)
export class PublicDomainEndingsController {
  constructor(private readonly endings: PublicDomainEndingsService) {}

  @Get()
  @Header('Cache-Control', 'public, max-age=300')
  @Header('Vary', 'X-Tenant, Origin')
  async list(@Query('currency') currency?: string): Promise<PublicDomainEndingDto[]> {
    return await this.endings.list(currency);
  }
}
