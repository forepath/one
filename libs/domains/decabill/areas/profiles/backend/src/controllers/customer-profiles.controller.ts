import type { CustomerProfileResponse } from '@decabill/profiles-api';
import { getUserFromRequest, type RequestWithUser } from '@forepath/decabill/backend/util-billing-access';
import { RequireScopes, SignedIn } from '@forepath/shared/backend/util-access';
import { ProtectedValue, type ProtectedValueOptions, Unprotected } from '@forepath/shared/backend/util-versions';
import { BadRequestException, Body, Controller, Get, NotFoundException, Post, Put, Req } from '@nestjs/common';

import { UpdateCustomerBillingCurrencyDto } from '../dto/customer-billing-currency.dto';
import { CustomerProfileDto } from '../dto/customer-profile.dto';
import { CustomerCurrencyService } from '../services/customer-currency.service';
import { CustomerProfileAnswersService } from '../services/customer-profile-answers.service';
import { CustomerProfilesService } from '../services/customer-profiles.service';

/** The own profile has no id in its address. Without a profile there is nothing that could be overwritten. */
const OWN_PROFILE: ProtectedValueOptions<CustomerProfilesController> = {
  key: (_controller, request) => `own-customer-profile:${getUserFromRequest(request).userId ?? ''}`,
  version: async (controller, request) => (await controller.get(request))?.version ?? '',
  current: async (controller, request) => await controller.get(request),
};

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
  @ProtectedValue(OWN_PROFILE)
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
  @ProtectedValue(OWN_PROFILE)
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
  @Unprotected('Only asks for the state of the VAT ID again')
  async revalidateVatId(@Req() req?: RequestWithUser): Promise<CustomerProfileResponse<Date>> {
    const userInfo = getUserFromRequest(req || ({} as RequestWithUser));

    if (!userInfo.userId) {
      throw new BadRequestException('User not authenticated');
    }

    const profile = await this.profiles.revalidateVatId(userInfo.userId);

    return await this.answers.toOwnProfile(profile);
  }
}
