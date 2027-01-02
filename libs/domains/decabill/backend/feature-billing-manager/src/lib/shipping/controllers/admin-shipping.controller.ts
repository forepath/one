import { getUserFromRequest, type RequestWithUser } from '@forepath/decabill/backend/util-billing-access';
import { RequireScopes, UserRole, UsersRoles } from '@forepath/identity/backend';
import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Post, Put, Req } from '@nestjs/common';

import { ShippingZoneInputDto, type ShippingZoneDto } from '../dto/shipping.dto';
import { ShippingAdminService } from '../services/shipping-admin.service';

/** Shipping zones with their weight brackets (shipping costs of goods orders and plans that ship goods). */
@Controller('admin/billing/shipping-zones')
@UsersRoles(UserRole.ADMIN, UserRole.MANAGER)
@RequireScopes('inventory:admin')
export class AdminShippingZonesController {
  constructor(private readonly shipping: ShippingAdminService) {}

  @Get()
  async list(): Promise<ShippingZoneDto[]> {
    return await this.shipping.list();
  }

  @Post()
  async create(@Body() dto: ShippingZoneInputDto, @Req() req?: RequestWithUser): Promise<ShippingZoneDto> {
    return await this.shipping.create(dto, actorId(req));
  }

  @Get(':id')
  async get(@Param('id', new ParseUUIDPipe({ version: '4' })) id: string): Promise<ShippingZoneDto> {
    return await this.shipping.get(id);
  }

  @Put(':id')
  async update(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() dto: ShippingZoneInputDto,
    @Req() req?: RequestWithUser,
  ): Promise<ShippingZoneDto> {
    return await this.shipping.update(id, dto, actorId(req));
  }

  @Delete(':id')
  @HttpCode(204)
  async delete(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Req() req?: RequestWithUser,
  ): Promise<void> {
    await this.shipping.delete(id, actorId(req));
  }
}

function actorId(req?: RequestWithUser): string | undefined {
  return getUserFromRequest(req ?? ({} as RequestWithUser)).userId ?? undefined;
}
