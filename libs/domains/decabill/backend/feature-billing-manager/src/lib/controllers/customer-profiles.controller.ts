import { getUserFromRequest, type RequestWithUser } from '@forepath/decabill/backend/util-billing-access';
import { RequireScopes, SignedIn } from '@forepath/identity/backend';
import { BadRequestException, Body, Controller, Get, NotFoundException, Post, Put, Req } from '@nestjs/common';

import { DocumentDeliveryChannel } from '../constants/document-delivery.constants';
import { normalizeNotificationRouting } from '../constants/notification-routing.constants';
import { UpdateCustomerBillingCurrencyDto } from '../dto/customer-billing-currency.dto';
import { CustomerProfileResponseDto } from '../dto/customer-profile-response.dto';
import { CustomerProfileDto } from '../dto/customer-profile.dto';
import { CustomerProfileEntity } from '../entities/customer-profile.entity';
import { OfferProfileSummaryService } from '../offers/services/offer-profile-summary.service';
import { PaymentProcessorFactory } from '../payment-processors/payment-processor.factory';
import { CustomerCurrencyService } from '../services/customer-currency.service';
import { CustomerProfilesService } from '../services/customer-profiles.service';
import { buildCustomerCurrencyInfo } from '../utils/customer-currency-info.util';

@SignedIn()
@Controller('customer-profile')
@RequireScopes('customer_profile:write')
export class CustomerProfilesController {
  constructor(
    private readonly customerProfilesService: CustomerProfilesService,
    private readonly paymentProcessorFactory: PaymentProcessorFactory,
    private readonly offerProfileSummaryService: OfferProfileSummaryService,
    private readonly customerCurrencyService: CustomerCurrencyService,
  ) {}

  @Get()
  @RequireScopes('customer_profile:read')
  async get(@Req() req?: RequestWithUser): Promise<CustomerProfileResponseDto | null> {
    const userInfo = getUserFromRequest(req || ({} as RequestWithUser));

    if (!userInfo.userId) {
      throw new BadRequestException('User not authenticated');
    }

    const profile = await this.customerProfilesService.getByUserId(userInfo.userId);

    return profile ? await this.mapToResponse(profile) : null;
  }

  @Post()
  async upsert(@Body() dto: CustomerProfileDto, @Req() req?: RequestWithUser): Promise<CustomerProfileResponseDto> {
    const userInfo = getUserFromRequest(req || ({} as RequestWithUser));

    if (!userInfo.userId) {
      throw new BadRequestException('User not authenticated');
    }

    const profile = await this.customerProfilesService.upsert(userInfo.userId, dto);

    return await this.mapToResponse(profile);
  }

  /**
   * Changes the billing currency (`null` = tenant default). Only while nothing is open: 409 with `blockers`
   * otherwise. The generic profile update never changes the currency.
   */
  @Put('currency')
  async updateCurrency(
    @Body() dto: UpdateCustomerBillingCurrencyDto,
    @Req() req?: RequestWithUser,
  ): Promise<CustomerProfileResponseDto> {
    const userInfo = getUserFromRequest(req || ({} as RequestWithUser));

    if (!userInfo.userId) {
      throw new BadRequestException('User not authenticated');
    }

    await this.customerCurrencyService.change(userInfo.userId, dto.currency || null);

    const profile = await this.customerProfilesService.getByUserId(userInfo.userId);

    if (!profile) {
      throw new NotFoundException('Billing profile not found');
    }

    return await this.mapToResponse(profile);
  }

  @Post('vat-id/revalidate')
  async revalidateVatId(@Req() req?: RequestWithUser): Promise<CustomerProfileResponseDto> {
    const userInfo = getUserFromRequest(req || ({} as RequestWithUser));

    if (!userInfo.userId) {
      throw new BadRequestException('User not authenticated');
    }

    const profile = await this.customerProfilesService.revalidateVatId(userInfo.userId);

    return await this.mapToResponse(profile);
  }

  private async mapToResponse(row: CustomerProfileEntity): Promise<CustomerProfileResponseDto> {
    const processorType = process.env.BILLING_DEFAULT_PAYMENT_PROCESSOR ?? 'stripe';
    let supportsAutoPayment = false;

    try {
      supportsAutoPayment = this.paymentProcessorFactory.getProcessor(processorType).supportsAutoPayment();
    } catch {
      supportsAutoPayment = false;
    }

    const offerCounts = await this.offerProfileSummaryService.getCustomerCounts(row.userId);
    const currency = await buildCustomerCurrencyInfo(this.customerCurrencyService, row);

    return {
      id: row.id,
      userId: row.userId,
      customerNumber: row.customerNumber,
      firstName: row.firstName,
      lastName: row.lastName,
      company: row.company,
      customerType: row.customerType,
      vatId: row.vatId,
      vatIdValidationStatus: row.vatIdValidationStatus,
      vatIdValidatedAt: row.vatIdValidatedAt,
      vatIdValidationSource: row.vatIdValidationSource,
      addressLine1: row.addressLine1,
      addressLine2: row.addressLine2,
      postalCode: row.postalCode,
      city: row.city,
      state: row.state,
      country: row.country,
      email: row.email,
      phone: row.phone,
      notificationRouting: normalizeNotificationRouting(row.notificationRouting),
      language: row.language ?? null,
      preferredDeliveryChannel: row.preferredDeliveryChannel ?? DocumentDeliveryChannel.EMAIL,
      postalDeliveryAvailable: this.customerProfilesService.isPostalDeliveryAvailable(),
      einvoiceFormat: row.einvoiceFormat ?? null,
      buyerReference: row.buyerReference ?? null,
      einvoiceEndpoint: row.einvoiceEndpoint ?? null,
      standingOrderReference: row.standingOrderReference ?? null,
      orderReferenceRequired: row.orderReferenceRequired ?? false,
      stripeCustomerId: row.stripeCustomerId,
      autoBillingEnabled: row.autoBillingEnabled ?? false,
      hasPaymentMethodOnFile: Boolean(row.defaultPaymentMethodExternalId),
      supportsAutoPayment,
      ...currency,
      pendingOffersCount: offerCounts.pendingOffersCount,
      actionRequiredOffersCount: offerCounts.actionRequiredOffersCount,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }
}
