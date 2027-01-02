import { getUserFromRequest, type RequestWithUser } from '@forepath/decabill/backend/util-billing-access';
import { RequireScopes, SignedIn } from '@forepath/identity/backend';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Req,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';

import { requireUserId } from '../../shop/controllers/customer-delivery-addresses.controller';
import {
  AddCartItemDto,
  ApplyCartPromotionCodeDto,
  CheckoutCartDto,
  UpdateCartDto,
  UpdateCartItemDto,
  type ApplyCartPromotionCodeResponseDto,
  type CartResponseDto,
  type CartSummaryDto,
  type CheckoutResponseDto,
} from '../dto/cart.dto';
import { CartService } from '../services/cart.service';
import { CheckoutService } from '../services/checkout.service';

/** Checkouts per client (address) and minute; double submits get 409 from the checkout claim anyway. */
export const CART_CHECKOUT_THROTTLE = { default: { limit: 5, ttl: 60_000 } };
/** Code attempts per client (address) and minute (no code enumeration). */
export const CART_PROMOTION_CODE_THROTTLE = { default: { limit: 10, ttl: 60_000 } };

/**
 * The calling customer's shopping cart (always the caller's own: no ids of other customers are accepted) and its
 * checkout.
 */
@SignedIn()
@Controller('cart')
@RequireScopes('cart:write')
export class CartController {
  constructor(
    private readonly cart: CartService,
    private readonly checkoutService: CheckoutService,
  ) {}

  /** The cart with live prices, stock and availability per line and the totals due with the order. */
  @RequireScopes('cart:read')
  @Get()
  async get(@Req() req?: RequestWithUser): Promise<CartResponseDto> {
    return await this.cart.get(requireUserId(req));
  }

  /** Revision and line count only (top bar counter). */
  @RequireScopes('cart:read')
  @Get('summary')
  async summary(@Req() req?: RequestWithUser): Promise<CartSummaryDto> {
    return await this.cart.summary(requireUserId(req));
  }

  @Put()
  async update(@Body() dto: UpdateCartDto, @Req() req?: RequestWithUser): Promise<CartResponseDto> {
    return await this.cart.update(requireUserId(req), dto);
  }

  @Delete()
  async clear(@Req() req?: RequestWithUser): Promise<CartResponseDto> {
    return await this.cart.clear(requireUserId(req));
  }

  @Post('items')
  async addItem(@Body() dto: AddCartItemDto, @Req() req?: RequestWithUser): Promise<CartResponseDto> {
    return await this.cart.addItem(requireUserId(req), dto);
  }

  @Patch('items/:id')
  async updateItem(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() dto: UpdateCartItemDto,
    @Req() req?: RequestWithUser,
  ): Promise<CartResponseDto> {
    return await this.cart.updateItem(requireUserId(req), id, dto);
  }

  @Delete('items/:id')
  async removeItem(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Req() req?: RequestWithUser,
  ): Promise<CartResponseDto> {
    return await this.cart.removeItem(requireUserId(req), id);
  }

  @Throttle(CART_PROMOTION_CODE_THROTTLE)
  @Post('promotion-code')
  @HttpCode(HttpStatus.OK)
  async applyPromotionCode(
    @Body() dto: ApplyCartPromotionCodeDto,
    @Req() req?: RequestWithUser,
  ): Promise<ApplyCartPromotionCodeResponseDto> {
    return await this.cart.applyPromotionCode(requireUserId(req), dto);
  }

  @Delete('items/:id/promotion-code')
  async removePromotionCode(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Req() req?: RequestWithUser,
  ): Promise<CartResponseDto> {
    return await this.cart.removePromotionCode(requireUserId(req), id);
  }

  /**
   * Orders the cart: one article order for the articles, one subscription per plan line. Tokens also need the order
   * scopes of what the cart holds (`orders:write` for articles, `subscriptions:write` for plans).
   */
  @Throttle(CART_CHECKOUT_THROTTLE)
  @Post('checkout')
  @HttpCode(HttpStatus.OK)
  async checkout(@Body() dto: CheckoutCartDto, @Req() req?: RequestWithUser): Promise<CheckoutResponseDto> {
    const userId = requireUserId(req);

    return await this.checkoutService.checkout(userId, dto, getUserFromRequest(req ?? ({} as RequestWithUser)));
  }
}
