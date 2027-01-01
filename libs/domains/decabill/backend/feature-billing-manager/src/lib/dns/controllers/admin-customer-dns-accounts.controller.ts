import { getUserFromRequest, type RequestWithUser } from '@forepath/decabill/backend/util-billing-access';
import { RequireScopes, UserRole, UsersRoles } from '@forepath/identity/backend';
import { Body, Controller, Get, Param, ParseIntPipe, ParseUUIDPipe, Patch, Post, Query, Req } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';

import { CUSTOMER_CLOUD_ACCOUNT_WRITE_THROTTLE } from '../../cloud-accounts/controllers/customer-cloud-accounts.controller';
import {
  AdminUpdateCustomerDnsAccountDto,
  type CustomerDnsAccountDomainDto,
  type CustomerDnsAccountListResponseDto,
  type CustomerDnsAccountResponseDto,
} from '../dto/customer-dns-account.dto';
import { CustomerDnsAccountsService } from '../services/customer-dns-accounts.service';

const uuid = new ParseUUIDPipe({ version: '4' });

/** DNS accounts of any customer of the tenant: read, verify and lock only, never the credentials. */
@Controller('admin/billing/customer-dns-accounts')
@UsersRoles(UserRole.ADMIN, UserRole.MANAGER)
export class AdminCustomerDnsAccountsController {
  constructor(private readonly accounts: CustomerDnsAccountsService) {}

  @Get()
  @RequireScopes('cloud_accounts:admin')
  async list(
    @Query('userId', uuid) userId: string,
    @Query('search') search?: string,
    @Query('limit', new ParseIntPipe({ optional: true })) limit?: number,
    @Query('offset', new ParseIntPipe({ optional: true })) offset?: number,
  ): Promise<CustomerDnsAccountListResponseDto> {
    await this.accounts.assertCustomerInTenant(userId);

    return await this.accounts.list(userId, { search, limit, offset });
  }

  @Get(':id')
  @RequireScopes('cloud_accounts:admin')
  async get(@Param('id', uuid) id: string): Promise<CustomerDnsAccountResponseDto> {
    return await this.accounts.get(await this.accounts.ownerOf(id), id);
  }

  @Get(':id/domains')
  @RequireScopes('cloud_accounts:admin')
  async domains(@Param('id', uuid) id: string): Promise<CustomerDnsAccountDomainDto[]> {
    return await this.accounts.listDomains(await this.accounts.ownerOf(id), id);
  }

  @Patch(':id')
  @RequireScopes('cloud_accounts:admin')
  async update(
    @Req() req: RequestWithUser,
    @Param('id', uuid) id: string,
    @Body() dto: AdminUpdateCustomerDnsAccountDto,
  ): Promise<CustomerDnsAccountResponseDto> {
    return await this.accounts.setActiveAsAdmin(id, dto.isActive, getUserFromRequest(req).userId ?? '');
  }

  @Post(':id/verify')
  @RequireScopes('cloud_accounts:admin')
  @Throttle(CUSTOMER_CLOUD_ACCOUNT_WRITE_THROTTLE)
  async verify(@Req() req: RequestWithUser, @Param('id', uuid) id: string): Promise<CustomerDnsAccountResponseDto> {
    return await this.accounts.verify(await this.accounts.ownerOf(id), id, {
      userId: getUserFromRequest(req).userId ?? null,
      isAdmin: true,
    });
  }
}
