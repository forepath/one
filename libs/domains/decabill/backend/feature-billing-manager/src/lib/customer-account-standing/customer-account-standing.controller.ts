import { getAuthenticatedUserFromRequest, type RequestWithUser } from '@forepath/decabill/backend/util-billing-access';
import { RequireScopes, SignedIn } from '@forepath/identity/backend';
import { Controller, Get, Req } from '@nestjs/common';

import type { AccountStanding } from './account-standing.types';
import { CustomerAccountStandingService } from './customer-account-standing.service';

/** The signed-in user's own account as a customer, whatever their role. */
@SignedIn()
@Controller('customer-account-standing')
export class CustomerAccountStandingController {
  constructor(private readonly standing: CustomerAccountStandingService) {}

  /** Both scopes: without invoices the step could look better than it is. */
  @Get()
  @RequireScopes('customer_profile:read', 'invoices:read')
  async get(@Req() req: RequestWithUser): Promise<AccountStanding> {
    return await this.standing.get(getAuthenticatedUserFromRequest(req).userId);
  }
}
