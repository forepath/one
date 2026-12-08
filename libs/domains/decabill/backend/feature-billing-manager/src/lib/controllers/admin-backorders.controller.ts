import { RequireScopes, UserRole, UsersRoles } from '@forepath/identity/backend';
import { Controller, Get, Query } from '@nestjs/common';

import {
  ListAdminBackordersQueryDto,
  type AdminBackordersPageDto,
  type AdminBackordersSummaryDto,
} from '../dto/admin-backorders.dto';
import { AdminBackordersService } from '../services/admin-backorders.service';

/**
 * Open backorders of all customers: plan backorders and backordered article orders (administrators and managers).
 * Actions: `POST /backorders/{id}/retry|cancel` (plan) and `POST /admin/billing/article-orders/{id}/retry|decline`
 * (article).
 */
@Controller('admin/billing/backorders')
@UsersRoles(UserRole.ADMIN, UserRole.MANAGER)
export class AdminBackordersController {
  constructor(private readonly backorders: AdminBackordersService) {}

  @RequireScopes('subscriptions:admin', 'orders:admin')
  @Get()
  async list(@Query() query: ListAdminBackordersQueryDto): Promise<AdminBackordersPageDto> {
    return await this.backorders.list(query);
  }

  @RequireScopes('subscriptions:admin', 'orders:admin')
  @Get('summary')
  async summary(): Promise<AdminBackordersSummaryDto> {
    return await this.backorders.summary();
  }
}
