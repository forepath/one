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

import {
  CreateCustomerCloudAccountDto,
  UpdateCustomerCloudAccountDto,
  type CustomerCloudAccountChoiceDto,
  type CustomerCloudAccountListResponseDto,
  type CustomerCloudAccountOptionsResponseDto,
  type CustomerCloudAccountResponseDto,
  type CustomerCloudAccountServiceDto,
} from '../dto/customer-cloud-account.dto';
import { CustomerCloudAccountsService } from '../services/customer-cloud-accounts.service';

/** Writes and verifications call the provider API: bounded per caller. */
export const CUSTOMER_CLOUD_ACCOUNT_WRITE_THROTTLE = { default: { limit: 20, ttl: 60_000 } };

function customerId(req: RequestWithUser): string {
  const user = getUserFromRequest(req);

  if (!user.userId) {
    throw new BadRequestException('User not authenticated');
  }

  return user.userId;
}

/** The caller's own cloud provider accounts ("bring your own cloud"). Credentials are write-only. */
@SignedIn()
@Controller('customer-cloud-accounts')
export class CustomerCloudAccountsController {
  constructor(private readonly accounts: CustomerCloudAccountsService) {}

  /** Providers and service types accounts can be added for. */
  @Get('options')
  @RequireScopes('cloud_accounts:read')
  async options(): Promise<CustomerCloudAccountOptionsResponseDto> {
    return await this.accounts.options();
  }

  /** Accounts the caller can choose when ordering a plan of the service type (valid + active, names only). */
  @Get('choices')
  @RequireScopes('cloud_accounts:read')
  async choices(
    @Req() req: RequestWithUser,
    @Query('serviceTypeId', new ParseUUIDPipe({ version: '4' })) serviceTypeId: string,
    @Query('providerId') providerId?: string,
  ): Promise<CustomerCloudAccountChoiceDto[]> {
    return await this.accounts.choicesFor(
      customerId(req),
      serviceTypeId,
      providerId?.trim() ? [providerId.trim()] : undefined,
    );
  }

  @Get()
  @RequireScopes('cloud_accounts:read')
  async list(
    @Req() req: RequestWithUser,
    @Query('search') search?: string,
    @Query('kind') kind?: string,
    @Query('limit', new ParseIntPipe({ optional: true })) limit?: number,
    @Query('offset', new ParseIntPipe({ optional: true })) offset?: number,
  ): Promise<CustomerCloudAccountListResponseDto> {
    return await this.accounts.list(customerId(req), { search, kind, limit, offset });
  }

  @Get(':id')
  @RequireScopes('cloud_accounts:read')
  async get(
    @Req() req: RequestWithUser,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
  ): Promise<CustomerCloudAccountResponseDto> {
    return await this.accounts.get(customerId(req), id);
  }

  @Get(':id/services')
  @RequireScopes('cloud_accounts:read')
  async services(
    @Req() req: RequestWithUser,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
  ): Promise<CustomerCloudAccountServiceDto[]> {
    return await this.accounts.listServices(customerId(req), id);
  }

  @Post()
  @RequireScopes('cloud_accounts:write')
  @Throttle(CUSTOMER_CLOUD_ACCOUNT_WRITE_THROTTLE)
  async create(
    @Req() req: RequestWithUser,
    @Body() dto: CreateCustomerCloudAccountDto,
  ): Promise<CustomerCloudAccountResponseDto> {
    const userId = customerId(req);

    return await this.accounts.create(userId, dto, { userId, isAdmin: false });
  }

  @Patch(':id')
  @RequireScopes('cloud_accounts:write')
  @Throttle(CUSTOMER_CLOUD_ACCOUNT_WRITE_THROTTLE)
  async update(
    @Req() req: RequestWithUser,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() dto: UpdateCustomerCloudAccountDto,
  ): Promise<CustomerCloudAccountResponseDto> {
    const userId = customerId(req);

    return await this.accounts.update(userId, id, dto, { userId, isAdmin: false });
  }

  @Post(':id/verify')
  @RequireScopes('cloud_accounts:write')
  @Throttle(CUSTOMER_CLOUD_ACCOUNT_WRITE_THROTTLE)
  async verify(
    @Req() req: RequestWithUser,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
  ): Promise<CustomerCloudAccountResponseDto> {
    const userId = customerId(req);

    return await this.accounts.verify(userId, id, { userId, isAdmin: false });
  }

  @Delete(':id')
  @RequireScopes('cloud_accounts:write')
  @HttpCode(HttpStatus.NO_CONTENT)
  async delete(
    @Req() req: RequestWithUser,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
  ): Promise<void> {
    const userId = customerId(req);

    await this.accounts.delete(userId, id, { userId, isAdmin: false });
  }
}
