import type { CustomerReferenceItem, CustomerReferenceList } from '@decabill/profiles-api';
import { getUserFromRequest, type RequestWithUser } from '@forepath/decabill/backend/util-billing-access';
import { RequireScopes, UserRole, UsersRoles } from '@forepath/shared/backend/util-access';
import { Protected } from '@forepath/shared/backend/util-versions';
import {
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

import { CUSTOMER_REFERENCE_VERSION } from '../constants/profile-versions.constants';
import { AdminCreateCustomerReferenceDto, UpdateCustomerReferenceDto } from '../dto/customer-reference.dto';
import { CustomerReferencesService } from '../services/references/customer-references.service';

function adminAccess(req: RequestWithUser): { userId: string | null; isAdmin: true } {
  return { userId: getUserFromRequest(req).userId ?? null, isAdmin: true };
}

/** References of any customer of the tenant (recorded e.g. when the purchase order arrives by email or letter). */
@Controller('admin/billing/customer-references')
@UsersRoles(UserRole.ADMIN, UserRole.MANAGER)
export class AdminCustomerReferencesController {
  constructor(private readonly references: CustomerReferencesService) {}

  @Get()
  @RequireScopes('references:admin')
  async list(
    @Query('userId', new ParseUUIDPipe({ version: '4' })) userId: string,
    @Query('kind') kind?: string,
    @Query('search') search?: string,
    @Query('limit', new ParseIntPipe({ optional: true })) limit?: number,
    @Query('offset', new ParseIntPipe({ optional: true })) offset?: number,
  ): Promise<CustomerReferenceList<Date>> {
    await this.references.assertCustomerInTenant(userId);

    return await this.references.list(userId, { kind, search, limit, offset });
  }

  @Get(':id')
  @RequireScopes('references:admin')
  async get(@Param('id', new ParseUUIDPipe({ version: '4' })) id: string): Promise<CustomerReferenceItem<Date>> {
    return await this.references.get(await this.references.getOwnerId(id), id);
  }

  @Post()
  @RequireScopes('references:admin')
  async create(
    @Req() req: RequestWithUser,
    @Body() dto: AdminCreateCustomerReferenceDto,
  ): Promise<CustomerReferenceItem<Date>> {
    await this.references.assertCustomerInTenant(dto.userId);

    return await this.references.create(dto.userId, dto, adminAccess(req));
  }

  @Patch(':id')
  @RequireScopes('references:admin')
  @Protected(CUSTOMER_REFERENCE_VERSION, {
    current: (references: AdminCustomerReferencesController, { params }) => references.get(String(params['id'])),
  })
  async update(
    @Req() req: RequestWithUser,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() dto: UpdateCustomerReferenceDto,
  ): Promise<CustomerReferenceItem<Date>> {
    return await this.references.update(await this.references.getOwnerId(id), id, dto, adminAccess(req));
  }

  @Delete(':id')
  @RequireScopes('references:admin')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Protected(CUSTOMER_REFERENCE_VERSION, {
    current: (references: AdminCustomerReferencesController, { params }) => references.get(String(params['id'])),
  })
  async delete(
    @Req() req: RequestWithUser,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
  ): Promise<void> {
    await this.references.delete(await this.references.getOwnerId(id), id, adminAccess(req));
  }
}
