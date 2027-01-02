import { BILLING_ADMIN_SCOPE, type BillingCapabilities } from '@decabill/platform-api';
import { RequireScopes, UserRole, UsersRoles } from '@forepath/shared/backend/util-access';
import { Controller, Get } from '@nestjs/common';

import { CapabilitiesService } from '../services/capabilities.service';

/** Tells the console of administrators and managers what is switched on. */
@Controller('admin/billing')
@UsersRoles(UserRole.ADMIN, UserRole.MANAGER)
export class AdminCapabilitiesController {
  constructor(private readonly capabilities: CapabilitiesService) {}

  @RequireScopes(BILLING_ADMIN_SCOPE)
  @Get('capabilities')
  getCapabilities(): BillingCapabilities {
    return this.capabilities.getCapabilities();
  }
}
