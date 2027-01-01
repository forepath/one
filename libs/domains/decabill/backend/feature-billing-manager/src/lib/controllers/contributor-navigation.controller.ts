import { getUserFromRequest, type RequestWithUser } from '@forepath/decabill/backend/util-billing-access';
import { isAdministrativeRole, RequireScopes, SignedIn } from '@forepath/identity/backend';
import { BadRequestException, Controller, Get, Req } from '@nestjs/common';

import { ContributorNavigationResponseDto } from '../dto/contributor-navigation-response.dto';
import { AddonNavigationService } from '../services/addon-navigation.service';

/**
 * Sidebar entries contributed by add-on modules for the signed-in user (host route, not a contributor controller).
 * Admin entries are only resolved for admins and managers.
 */
@SignedIn()
@Controller('contributor/navigation')
export class ContributorNavigationController {
  constructor(private readonly addonNavigation: AddonNavigationService) {}

  @RequireScopes('subscriptions:read')
  @Get()
  async list(@Req() req?: RequestWithUser): Promise<ContributorNavigationResponseDto> {
    const userInfo = getUserFromRequest(req ?? ({} as RequestWithUser));

    if (!userInfo.userId) {
      throw new BadRequestException('User not authenticated');
    }

    return await this.addonNavigation.resolveForUser({
      userId: userInfo.userId,
      isAdmin: isAdministrativeRole(userInfo.userRole),
    });
  }
}
