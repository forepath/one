import type { CustomerProfileResponse } from '@decabill/profiles-api';
import { getUserFromRequest, type RequestWithUser } from '@forepath/decabill/backend/util-billing-access';
import { RequireScopes, SignedIn } from '@forepath/shared/backend/util-access';
import { BadRequestException, Body, Controller, Get, NotFoundException, Post, Put, Req } from '@nestjs/common';

import { UpdateCustomerBillingCurrencyDto } from '../dto/customer-billing-currency.dto';
import { CustomerProfileDto } from '../dto/customer-profile.dto';
import { CustomerCurrencyService } from '../services/customer-currency.service';
import { CustomerProfileAnswersService } from '../services/customer-profile-answers.service';
import { CustomerProfilesService } from '../services/customer-profiles.service';

@SignedIn()
@Controller('customer-profile')
@RequireScopes('customer_profile:write')
export class CustomerProfilesController {
  constructor(
    private readonly profiles: CustomerProfilesService,
    private readonly currencies: CustomerCurrencyService,
    private readonly answers: CustomerProfileAnswersService,
  ) {}

  @Get()
  @RequireScopes('customer_profile:read')
  async get(@Req() req?: RequestWithUser): Promise<CustomerProfileResponse<Date> | null> {
    const userInfo = getUserFromRequest(req || ({} as RequestWithUser));

    if (!userInfo.userId) {
      throw new BadRequestException('User not authenticated');
    }

    const profile = await this.profiles.findByUserId(userInfo.userId);

    return profile ? await this.answers.toOwnProfile(profile) : null;
  }

  @Post()
  async upsert(@Body() dto: CustomerProfileDto, @Req() req?: RequestWithUser): Promise<CustomerProfileResponse<Date>> {
    const userInfo = getUserFromRequest(req || ({} as RequestWithUser));

    if (!userInfo.userId) {
      throw new BadRequestException('User not authenticated');
    }

    const profile = await this.profiles.upsert(userInfo.userId, dto);

    return await this.answers.toOwnProfile(profile);
  }

  /**
   * Changes the billing currency (`null` = tenant default). Only while nothing is open: 409 with `blockers`
   * otherwise. The generic profile update never changes the currency.
   */
  @Put('currency')
  async updateCurrency(
    @Body() dto: UpdateCustomerBillingCurrencyDto,
    @Req() req?: RequestWithUser,
  ): Promise<CustomerProfileResponse<Date>> {
    const userInfo = getUserFromRequest(req || ({} as RequestWithUser));

    if (!userInfo.userId) {
      throw new BadRequestException('User not authenticated');
    }

    await this.currencies.change(userInfo.userId, dto.currency || null);

    const profile = await this.profiles.findByUserId(userInfo.userId);

    if (!profile) {
      throw new NotFoundException('Billing profile not found');
    }

    return await this.answers.toOwnProfile(profile);
  }

  @Post('vat-id/revalidate')
  async revalidateVatId(@Req() req?: RequestWithUser): Promise<CustomerProfileResponse<Date>> {
    const userInfo = getUserFromRequest(req || ({} as RequestWithUser));

    if (!userInfo.userId) {
      throw new BadRequestException('User not authenticated');
    }

    const profile = await this.profiles.revalidateVatId(userInfo.userId);

    return await this.answers.toOwnProfile(profile);
  }
}
