import { getUserFromRequest, type RequestWithUser } from '@forepath/decabill/backend/util-billing-access';
import { RequireScopes, SignedIn, UserRole, UsersRoles } from '@forepath/identity/backend';
import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Post, Query, Req } from '@nestjs/common';

import type { InventoryWithdrawalRequestResponseDto } from '../../inventory/dto/inventory.dto';
import { InventoryWithdrawalRequestsService } from '../../inventory/services/inventory-withdrawal-requests.service';
import { requireUserId } from '../../shop/controllers/customer-delivery-addresses.controller';
import {
  AddShipmentRequestsDto,
  CreateShipmentDto,
  ListOwnShipmentsQueryDto,
  ListShipmentsQueryDto,
  ShipmentCarrierCostDto,
  ShipmentCarrierDataDto,
  ShipmentCarrierDto,
  type ShipmentResponseDto,
  type ShipmentsPageDto,
  type ShipmentsSummaryDto,
} from '../dto/shipment.dto';
import { ShipmentCarriersService } from '../services/shipment-carriers.service';
import { ShipmentsService } from '../services/shipments.service';

const UUID = new ParseUUIDPipe({ version: '4' });

/** The caller's shipped and delivered shipments (open ones are still being packed). */
@SignedIn()
@Controller('shipments')
export class ShipmentsController {
  constructor(private readonly shipments: ShipmentsService) {}

  @RequireScopes('orders:read')
  @Get()
  async list(@Query() query: ListOwnShipmentsQueryDto, @Req() req?: RequestWithUser): Promise<ShipmentsPageDto> {
    return await this.shipments.listOwn(requireUserId(req), query);
  }

  @RequireScopes('orders:read')
  @Get('summary')
  async summary(@Req() req?: RequestWithUser): Promise<ShipmentsSummaryDto> {
    return await this.shipments.summaryOwn(requireUserId(req));
  }

  @RequireScopes('orders:read')
  @Get(':id')
  async get(@Param('id', UUID) id: string, @Req() req?: RequestWithUser): Promise<ShipmentResponseDto> {
    return await this.shipments.getOwn(id, requireUserId(req));
  }
}

/** Shipments of withdrawn goods (administrators and managers). */
@Controller('admin/billing/shipments')
@UsersRoles(UserRole.ADMIN, UserRole.MANAGER)
export class AdminShipmentsController {
  constructor(
    private readonly shipments: ShipmentsService,
    private readonly carriers: ShipmentCarriersService,
    private readonly requests: InventoryWithdrawalRequestsService,
  ) {}

  @RequireScopes('inventory:admin')
  @Get()
  async list(@Query() query: ListShipmentsQueryDto): Promise<ShipmentsPageDto> {
    return await this.shipments.list(query);
  }

  @RequireScopes('inventory:admin')
  @Get('summary')
  async summary(): Promise<ShipmentsSummaryDto> {
    return await this.shipments.summary();
  }

  /** Delivery services to choose from. `other` is always possible and not in the list. */
  @RequireScopes('inventory:admin')
  @Get('carriers')
  listCarriers(): ShipmentCarrierDto[] {
    return this.carriers.list().map(({ code, label }) => ({ code, label }));
  }

  @RequireScopes('inventory:admin')
  @Get('for-request/:requestId')
  async forRequest(@Param('requestId', UUID) requestId: string): Promise<ShipmentResponseDto[]> {
    return await this.shipments.openForRequest(requestId);
  }

  @RequireScopes('inventory:admin')
  @Get(':id')
  async get(@Param('id', UUID) id: string): Promise<ShipmentResponseDto> {
    return await this.shipments.get(id);
  }

  @RequireScopes('inventory:admin')
  @Get(':id/candidates')
  async candidates(@Param('id', UUID) id: string): Promise<InventoryWithdrawalRequestResponseDto[]> {
    return await this.requests.responsesFor(await this.shipments.candidates(id));
  }

  @RequireScopes('inventory:admin')
  @Post()
  async create(@Body() dto: CreateShipmentDto, @Req() req?: RequestWithUser): Promise<ShipmentResponseDto> {
    return await this.shipments.create(dto, adminId(req));
  }

  @RequireScopes('inventory:admin')
  @Post(':id')
  async update(@Param('id', UUID) id: string, @Body() dto: ShipmentCarrierDataDto): Promise<ShipmentResponseDto> {
    return await this.shipments.update(id, dto);
  }

  @RequireScopes('inventory:admin')
  @Post(':id/requests')
  async addRequests(
    @Param('id', UUID) id: string,
    @Body() dto: AddShipmentRequestsDto,
    @Req() req?: RequestWithUser,
  ): Promise<ShipmentResponseDto> {
    return await this.shipments.addRequests(id, dto, adminId(req));
  }

  @RequireScopes('inventory:admin')
  @Post(':id/requests/:requestId/remove')
  async removeRequest(
    @Param('id', UUID) id: string,
    @Param('requestId', UUID) requestId: string,
    @Req() req?: RequestWithUser,
  ): Promise<ShipmentResponseDto> {
    return await this.shipments.removeRequest(id, requestId, adminId(req));
  }

  @RequireScopes('inventory:admin')
  @Post(':id/ship')
  async ship(
    @Param('id', UUID) id: string,
    @Body() dto: ShipmentCarrierDataDto,
    @Req() req?: RequestWithUser,
  ): Promise<ShipmentResponseDto> {
    return await this.shipments.ship(id, dto, adminId(req));
  }

  @RequireScopes('inventory:admin')
  @Post(':id/carrier-cost')
  async setCarrierCost(
    @Param('id', UUID) id: string,
    @Body() dto: ShipmentCarrierCostDto,
    @Req() req?: RequestWithUser,
  ): Promise<ShipmentResponseDto> {
    return await this.shipments.setCarrierCost(id, dto, adminId(req));
  }

  @RequireScopes('inventory:admin')
  @Post(':id/deliver')
  async deliver(@Param('id', UUID) id: string, @Req() req?: RequestWithUser): Promise<ShipmentResponseDto> {
    return await this.shipments.deliver(id, adminId(req));
  }

  @RequireScopes('inventory:admin')
  @Delete(':id')
  @HttpCode(204)
  async delete(@Param('id', UUID) id: string, @Req() req?: RequestWithUser): Promise<void> {
    await this.shipments.delete(id, adminId(req));
  }
}

function adminId(req?: RequestWithUser): string | undefined {
  return getUserFromRequest(req || ({} as RequestWithUser)).userId ?? undefined;
}
