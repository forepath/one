import { getAuthenticatedUserFromRequest, type RequestWithUser } from '@forepath/decabill/backend/util-billing-access';
import type { CustomerTaskView } from '@forepath/decabill/backend/util-contributor-host';
import { getMissingPatScopes, RequireScopes, SignedIn } from '@forepath/identity/backend';
import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Put, Req } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';

import { CheckCustomerTaskDto, CustomerTaskParamsDto, type CustomerTaskListDto } from './customer-tasks.dto';
import { CustomerTasksService, type CustomerTaskCaller } from './customer-tasks.service';

const WRITE_THROTTLE = { default: { limit: 60, ttl: 60_000 } };

/** The signed-in user's own tasks as a customer. The role is never looked at: staff get no tenant-wide to-dos here. */
@SignedIn()
@Controller('customer-tasks')
@RequireScopes('notifications:write')
export class CustomerTasksController {
  constructor(private readonly tasks: CustomerTasksService) {}

  @Get()
  @RequireScopes('notifications:read')
  async list(@Req() req: RequestWithUser): Promise<CustomerTaskListDto> {
    return { items: await this.tasks.list(callerOf(req)) };
  }

  @Put(':type/:itemId/check')
  @Throttle(WRITE_THROTTLE)
  async check(
    @Req() req: RequestWithUser,
    @Param() params: CustomerTaskParamsDto,
    @Body() dto: CheckCustomerTaskDto,
  ): Promise<CustomerTaskView> {
    return await this.tasks.check(callerOf(req), params, dto.until);
  }

  @Delete(':type/:itemId/check')
  @Throttle(WRITE_THROTTLE)
  @HttpCode(HttpStatus.NO_CONTENT)
  async uncheck(@Req() req: RequestWithUser, @Param() params: CustomerTaskParamsDto): Promise<void> {
    await this.tasks.uncheck(callerOf(req), params);
  }
}

/** Access tokens only see tasks from data their scopes cover. */
function callerOf(req: RequestWithUser): CustomerTaskCaller {
  const { userId, amr, scopes } = getAuthenticatedUserFromRequest(req);
  const granted = (amr ?? []).includes('pat') ? (scopes ?? []) : null;

  return { userId, mayRead: (scope) => granted === null || getMissingPatScopes(granted, [scope]).length === 0 };
}
