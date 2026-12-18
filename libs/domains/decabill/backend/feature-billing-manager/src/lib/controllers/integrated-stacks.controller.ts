import { RequireScopes, UserRole, UsersRoles } from '@forepath/identity/backend';
import { Body, Controller, Get, Optional, Param, Put } from '@nestjs/common';

import { IntegratedStackChildAddonsResponseDto, UpdateChildAddonsDto } from '../dto/child-addons.dto';
import { BillingNotificationPublisher } from '../notifications/billing-notification.publisher';
import { AddonChildrenService } from '../services/addon-children.service';
import { sanitizeContributorSourceKey } from '../utils/contributor-nest.types';

/**
 * Admin settings of integrated stacks (first-party contributors and DYNAMIC_INTEGRATED_STACK_MODULES).
 * Deprecated: the stacks are integrated scripts in `/scripts`; these routes read and write the same rows.
 */
@Controller('integrated-stacks')
@RequireScopes('catalog:admin')
export class IntegratedStacksController {
  constructor(
    private readonly addonChildrenService: AddonChildrenService,
    @Optional() private readonly notifications?: BillingNotificationPublisher,
  ) {}

  @Get()
  @UsersRoles(UserRole.ADMIN, UserRole.MANAGER)
  async list(): Promise<IntegratedStackChildAddonsResponseDto[]> {
    return await this.addonChildrenService.listIntegratedStacks();
  }

  @Put(':key/child-addons')
  @UsersRoles(UserRole.ADMIN, UserRole.MANAGER)
  async updateChildAddons(
    @Param('key') key: string,
    @Body() dto: UpdateChildAddonsDto,
  ): Promise<IntegratedStackChildAddonsResponseDto> {
    let stackKey: string;

    try {
      stackKey = sanitizeContributorSourceKey(key);
    } catch {
      stackKey = '';
    }

    const view = await this.addonChildrenService.updateIntegratedStackChildAddons(
      stackKey,
      dto.childAddonIds ?? [],
      dto.mandatoryChildAddonIds ?? [],
    );
    const script = await this.addonChildrenService.integratedScriptOf(stackKey);

    if (script) {
      this.notifications?.publishScript('script.updated', script);
    }

    return view;
  }
}
