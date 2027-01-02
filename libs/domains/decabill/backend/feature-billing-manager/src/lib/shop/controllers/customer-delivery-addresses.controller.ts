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
  ParseUUIDPipe,
  Post,
  Put,
  Req,
} from '@nestjs/common';

import {
  DeliveryAddressDto,
  type DeliveryAddressesResponseDto,
  type DeliveryAddressResponseDto,
} from '../dto/delivery-address.dto';
import { DeliveryAddressesService } from '../services/delivery-addresses.service';

/** The calling customer's saved delivery addresses (goods of article orders and plans with articles). */
@SignedIn()
@Controller('customer-profile/delivery-addresses')
@RequireScopes('customer_profile:write')
export class CustomerDeliveryAddressesController {
  constructor(private readonly deliveryAddresses: DeliveryAddressesService) {}

  @Get()
  @RequireScopes('customer_profile:read')
  async list(@Req() req?: RequestWithUser): Promise<DeliveryAddressesResponseDto> {
    return await this.deliveryAddresses.list(requireUserId(req));
  }

  @Post()
  async create(@Body() dto: DeliveryAddressDto, @Req() req?: RequestWithUser): Promise<DeliveryAddressResponseDto> {
    return await this.deliveryAddresses.create(requireUserId(req), dto);
  }

  @Put(':id')
  async update(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() dto: DeliveryAddressDto,
    @Req() req?: RequestWithUser,
  ): Promise<DeliveryAddressResponseDto> {
    return await this.deliveryAddresses.update(requireUserId(req), id, dto);
  }

  @Post(':id/default')
  async setDefault(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Req() req?: RequestWithUser,
  ): Promise<DeliveryAddressResponseDto> {
    return await this.deliveryAddresses.setDefault(requireUserId(req), id);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async delete(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Req() req?: RequestWithUser,
  ): Promise<void> {
    await this.deliveryAddresses.delete(requireUserId(req), id);
  }
}

export function requireUserId(req?: RequestWithUser): string {
  const userInfo = getUserFromRequest(req || ({} as RequestWithUser));

  if (!userInfo.userId) {
    throw new BadRequestException('User not authenticated');
  }

  return userInfo.userId;
}
