import { RequireScopes, UserRole, UsersRoles } from '@forepath/identity/backend';
import { Body, Controller, Get, Param, Put } from '@nestjs/common';

import { IntegratedStackChildAddonsResponseDto, UpdateChildAddonsDto } from '../dto/child-addons.dto';
import { AddonChildrenService } from '../services/addon-children.service';
import { sanitizeContributorSourceKey } from '../utils/contributor-nest.types';

/** Admin settings of integrated stacks (first-party contributors and DYNAMIC_INTEGRATED_STACK_MODULES). */
@Controller('integrated-stacks')
@RequireScopes('catalog:admin')
export class IntegratedStacksController {
  constructor(private readonly addonChildrenService: AddonChildrenService) {}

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

    return await this.addonChildrenService.updateIntegratedStackChildAddons(
      stackKey,
      dto.childAddonIds ?? [],
      dto.mandatoryChildAddonIds ?? [],
    );
  }
}
