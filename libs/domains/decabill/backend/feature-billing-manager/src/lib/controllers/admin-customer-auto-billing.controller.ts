import {
  type CustomerProfileResponse,
  type CustomerRecord,
  CUSTOMERS,
  type CustomersApi,
} from '@decabill/profiles-api';
import { RequireScopes, UserRole, UsersRoles } from '@forepath/identity/backend';
import { Controller, HttpCode, HttpStatus, Inject, Param, ParseUUIDPipe, Post } from '@nestjs/common';

import { PaymentProcessorFactory } from '../payment-processors/payment-processor.factory';
import { AutoBillingService } from '../services/auto-billing.service';

@Controller('admin/billing/customer-profiles/:id/auto-billing')
@UsersRoles(UserRole.ADMIN, UserRole.MANAGER)
@RequireScopes('customer_profile:admin')
export class AdminCustomerAutoBillingController {
  constructor(
    private readonly autoBillingService: AutoBillingService,
    @Inject(CUSTOMERS) private readonly customers: CustomersApi,
    private readonly paymentProcessorFactory: PaymentProcessorFactory,
  ) {}

  @Post('setup')
  async setup(@Param('id', new ParseUUIDPipe({ version: '4' })) id: string): Promise<{ setupUrl: string }> {
    const profile = await this.customers.getById(id);

    return await this.autoBillingService.createSetupSessionForUser(profile.userId);
  }

  @Post('enable')
  async enable(@Param('id', new ParseUUIDPipe({ version: '4' })) id: string): Promise<CustomerProfileResponse<Date>> {
    const profile = await this.customers.getById(id);
    const updated = await this.autoBillingService.enableForUser(profile.userId);

    return this.mapToResponse(updated);
  }

  @Post('disable')
  @HttpCode(HttpStatus.OK)
  async disable(@Param('id', new ParseUUIDPipe({ version: '4' })) id: string): Promise<CustomerProfileResponse<Date>> {
    const profile = await this.customers.getById(id);
    const updated = await this.autoBillingService.disableForUser(profile.userId);

    return this.mapToResponse(updated);
  }

  private mapToResponse(row: CustomerRecord): CustomerProfileResponse<Date> {
    const processorType = this.autoBillingService.resolveDefaultProcessorType();
    let supportsAutoPayment = false;

    try {
      supportsAutoPayment = this.paymentProcessorFactory.getProcessor(processorType).supportsAutoPayment();
    } catch {
      supportsAutoPayment = false;
    }

    return {
      id: row.id,
      userId: row.userId,
      customerNumber: row.customerNumber,
      firstName: row.firstName,
      lastName: row.lastName,
      company: row.company,
      addressLine1: row.addressLine1,
      addressLine2: row.addressLine2,
      postalCode: row.postalCode,
      city: row.city,
      state: row.state,
      country: row.country,
      email: row.email,
      phone: row.phone,
      stripeCustomerId: row.stripeCustomerId,
      autoBillingEnabled: row.autoBillingEnabled ?? false,
      hasPaymentMethodOnFile: Boolean(row.defaultPaymentMethodExternalId),
      supportsAutoPayment,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      version: this.customers.versionOf(row),
    };
  }
}
