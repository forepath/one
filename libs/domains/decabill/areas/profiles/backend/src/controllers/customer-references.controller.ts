import type { CustomerReferenceItem, CustomerReferenceList } from '@decabill/profiles-api';
import { getUserFromRequest, type RequestWithUser } from '@forepath/decabill/backend/util-billing-access';
import { RequireScopes, SignedIn } from '@forepath/shared/backend/util-access';
import { Protected } from '@forepath/shared/backend/util-versions';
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

import { CUSTOMER_REFERENCE_VERSION } from '../constants/profile-versions.constants';
import { CreateCustomerReferenceDto, UpdateCustomerReferenceDto } from '../dto/customer-reference.dto';
import { CustomerReferencesService } from '../services/references/customer-references.service';

function customerId(req: RequestWithUser): string {
  const user = getUserFromRequest(req);

  if (!user.userId) {
    throw new BadRequestException('User not authenticated');
  }

  return user.userId;
}

/** The caller's own references ("your reference") and their documents. */
@SignedIn()
@Controller('customer-references')
export class CustomerReferencesController {
  constructor(private readonly references: CustomerReferencesService) {}

  @Get()
  @RequireScopes('references:read')
  async list(
    @Req() req: RequestWithUser,
    @Query('kind') kind?: string,
    @Query('search') search?: string,
    @Query('limit', new ParseIntPipe({ optional: true })) limit?: number,
    @Query('offset', new ParseIntPipe({ optional: true })) offset?: number,
  ): Promise<CustomerReferenceList<Date>> {
    return await this.references.list(customerId(req), { kind, search, limit, offset });
  }

  @Get(':id')
  @RequireScopes('references:read')
  async get(
    @Req() req: RequestWithUser,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
  ): Promise<CustomerReferenceItem<Date>> {
    return await this.references.get(customerId(req), id);
  }

  @Post()
  @RequireScopes('references:write')
  async create(
    @Req() req: RequestWithUser,
    @Body() dto: CreateCustomerReferenceDto,
  ): Promise<CustomerReferenceItem<Date>> {
    const userId = customerId(req);

    return await this.references.create(userId, dto, { userId, isAdmin: false });
  }

  @Patch(':id')
  @RequireScopes('references:write')
  @Protected(CUSTOMER_REFERENCE_VERSION, {
    current: (references: CustomerReferencesController, request) =>
      references.get(request, String(request.params['id'])),
  })
  async update(
    @Req() req: RequestWithUser,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() dto: UpdateCustomerReferenceDto,
  ): Promise<CustomerReferenceItem<Date>> {
    const userId = customerId(req);

    return await this.references.update(userId, id, dto, { userId, isAdmin: false });
  }

  @Delete(':id')
  @RequireScopes('references:write')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Protected(CUSTOMER_REFERENCE_VERSION, {
    current: (references: CustomerReferencesController, request) =>
      references.get(request, String(request.params['id'])),
  })
  async delete(
    @Req() req: RequestWithUser,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
  ): Promise<void> {
    const userId = customerId(req);

    await this.references.delete(userId, id, { userId, isAdmin: false });
  }
}
