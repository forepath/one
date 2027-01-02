import { getUserFromRequest, type RequestWithUser } from '@forepath/decabill/backend/util-billing-access';
import { CUSTOMER_CLOUD_ACCOUNT_WRITE_THROTTLE } from '@forepath/decabill/backend/util-contributor-host';
import { RequireScopes, UserRole, UsersRoles } from '@forepath/identity/backend';
import { Body, Controller, Get, Param, ParseIntPipe, ParseUUIDPipe, Patch, Post, Query, Req } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';

import {
  AdminUpdateCustomerCloudAccountDto,
  type CustomerCloudAccountChoiceDto,
  type CustomerCloudAccountListResponseDto,
  type CustomerCloudAccountResponseDto,
  type CustomerCloudAccountServiceDto,
} from '../dto/customer-cloud-account.dto';
import { CustomerCloudAccountsService } from '../services/customer-cloud-accounts.service';

/**
 * Cloud accounts of any customer of the tenant: read, verify and lock only. Admins never see or change the
 * credentials (they belong to the customer).
 */
@Controller('admin/billing/customer-cloud-accounts')
@UsersRoles(UserRole.ADMIN, UserRole.MANAGER)
export class AdminCustomerCloudAccountsController {
  constructor(private readonly accounts: CustomerCloudAccountsService) {}

  @Get()
  @RequireScopes('cloud_accounts:admin')
  async list(
    @Query('userId', new ParseUUIDPipe({ version: '4' })) userId: string,
    @Query('search') search?: string,
    @Query('limit', new ParseIntPipe({ optional: true })) limit?: number,
    @Query('offset', new ParseIntPipe({ optional: true })) offset?: number,
  ): Promise<CustomerCloudAccountListResponseDto> {
    await this.accounts.assertCustomerInTenant(userId);

    return await this.accounts.list(userId, { search, limit, offset });
  }

  /** Accounts an employee may recommend on an offer line (valid + active accounts of the customer, names only). */
  @Get('choices')
  @RequireScopes('cloud_accounts:admin')
  async choices(
    @Query('userId', new ParseUUIDPipe({ version: '4' })) userId: string,
    @Query('serviceTypeId', new ParseUUIDPipe({ version: '4' })) serviceTypeId: string,
  ): Promise<CustomerCloudAccountChoiceDto[]> {
    await this.accounts.assertCustomerInTenant(userId);

    return await this.accounts.choicesFor(userId, serviceTypeId);
  }

  @Get(':id')
  @RequireScopes('cloud_accounts:admin')
  async get(@Param('id', new ParseUUIDPipe({ version: '4' })) id: string): Promise<CustomerCloudAccountResponseDto> {
    return await this.accounts.get(await this.accounts.ownerOf(id), id);
  }

  @Get(':id/services')
  @RequireScopes('cloud_accounts:admin')
  async services(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
  ): Promise<CustomerCloudAccountServiceDto[]> {
    return await this.accounts.listServices(await this.accounts.ownerOf(id), id);
  }

  @Patch(':id')
  @RequireScopes('cloud_accounts:admin')
  async update(
    @Req() req: RequestWithUser,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() dto: AdminUpdateCustomerCloudAccountDto,
  ): Promise<CustomerCloudAccountResponseDto> {
    return await this.accounts.setActiveAsAdmin(id, dto.isActive, getUserFromRequest(req).userId ?? '');
  }

  @Post(':id/verify')
  @RequireScopes('cloud_accounts:admin')
  @Throttle(CUSTOMER_CLOUD_ACCOUNT_WRITE_THROTTLE)
  async verify(
    @Req() req: RequestWithUser,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
  ): Promise<CustomerCloudAccountResponseDto> {
    return await this.accounts.verify(await this.accounts.ownerOf(id), id, {
      userId: getUserFromRequest(req).userId ?? null,
      isAdmin: true,
    });
  }
}
