import { getUserFromRequest, type RequestWithUser } from '@forepath/decabill/backend/util-billing-access';
import { RequireScopes, SignedIn } from '@forepath/identity/backend';
import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';

import { CUSTOMER_CLOUD_ACCOUNT_WRITE_THROTTLE } from '../../cloud-accounts/controllers/customer-cloud-accounts.controller';
import {
  CreateCustomerDnsAccountDto,
  UpdateCustomerDnsAccountDto,
  type CustomerDnsAccountDomainDto,
  type CustomerDnsAccountListResponseDto,
  type CustomerDnsAccountOptionsResponseDto,
  type CustomerDnsAccountResponseDto,
  type CustomerDnsAccountZoneDto,
} from '../dto/customer-dns-account.dto';
import { CustomerDnsAccountsService } from '../services/customer-dns-accounts.service';

const uuid = new ParseUUIDPipe({ version: '4' });

function customerId(req: RequestWithUser): string {
  const { userId } = getUserFromRequest(req);

  if (!userId) throw new BadRequestException('User not authenticated');

  return userId;
}

/** The caller's own accounts at DNS providers. Credentials are write-only. */
@SignedIn()
@Controller('customer-dns-accounts')
export class CustomerDnsAccountsController {
  constructor(private readonly accounts: CustomerDnsAccountsService) {}

  @Get('options')
  @RequireScopes('cloud_accounts:read')
  options(): CustomerDnsAccountOptionsResponseDto {
    return this.accounts.options();
  }

  @Get()
  @RequireScopes('cloud_accounts:read')
  async list(
    @Req() req: RequestWithUser,
    @Query('search') search?: string,
    @Query('limit', new ParseIntPipe({ optional: true })) limit?: number,
    @Query('offset', new ParseIntPipe({ optional: true })) offset?: number,
  ): Promise<CustomerDnsAccountListResponseDto> {
    return await this.accounts.list(customerId(req), { search, limit, offset });
  }

  @Get(':id')
  @RequireScopes('cloud_accounts:read')
  async get(@Req() req: RequestWithUser, @Param('id', uuid) id: string): Promise<CustomerDnsAccountResponseDto> {
    return await this.accounts.get(customerId(req), id);
  }

  @Get(':id/domains')
  @RequireScopes('cloud_accounts:read')
  async domains(@Req() req: RequestWithUser, @Param('id', uuid) id: string): Promise<CustomerDnsAccountDomainDto[]> {
    return await this.accounts.listDomains(customerId(req), id);
  }

  /** Zones that exist in the account at the provider (asks the provider). */
  @Get(':id/zones')
  @RequireScopes('cloud_accounts:read')
  @Throttle(CUSTOMER_CLOUD_ACCOUNT_WRITE_THROTTLE)
  async zones(@Req() req: RequestWithUser, @Param('id', uuid) id: string): Promise<CustomerDnsAccountZoneDto[]> {
    return await this.accounts.listProviderZones(customerId(req), id);
  }

  @Post()
  @RequireScopes('cloud_accounts:write')
  @Throttle(CUSTOMER_CLOUD_ACCOUNT_WRITE_THROTTLE)
  async create(
    @Req() req: RequestWithUser,
    @Body() dto: CreateCustomerDnsAccountDto,
  ): Promise<CustomerDnsAccountResponseDto> {
    const userId = customerId(req);

    return await this.accounts.create(userId, dto, { userId, isAdmin: false });
  }

  @Patch(':id')
  @RequireScopes('cloud_accounts:write')
  @Throttle(CUSTOMER_CLOUD_ACCOUNT_WRITE_THROTTLE)
  async update(
    @Req() req: RequestWithUser,
    @Param('id', uuid) id: string,
    @Body() dto: UpdateCustomerDnsAccountDto,
  ): Promise<CustomerDnsAccountResponseDto> {
    const userId = customerId(req);

    return await this.accounts.update(userId, id, dto, { userId, isAdmin: false });
  }

  @Post(':id/verify')
  @RequireScopes('cloud_accounts:write')
  @Throttle(CUSTOMER_CLOUD_ACCOUNT_WRITE_THROTTLE)
  async verify(@Req() req: RequestWithUser, @Param('id', uuid) id: string): Promise<CustomerDnsAccountResponseDto> {
    const userId = customerId(req);

    return await this.accounts.verify(userId, id, { userId, isAdmin: false });
  }

  @Delete(':id')
  @RequireScopes('cloud_accounts:write')
  @HttpCode(HttpStatus.NO_CONTENT)
  async delete(@Req() req: RequestWithUser, @Param('id', uuid) id: string): Promise<void> {
    const userId = customerId(req);

    await this.accounts.delete(userId, id, { userId, isAdmin: false });
  }
}
