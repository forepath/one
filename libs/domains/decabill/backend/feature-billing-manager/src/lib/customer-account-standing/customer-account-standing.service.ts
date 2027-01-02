import { CUSTOMERS, type CustomersApi } from '@decabill/profiles-api';
import { Inject, Injectable } from '@nestjs/common';

import { PaymentProcessorFactory } from '../payment-processors/payment-processor.factory';
import { AccountSecurityRepository } from '../repositories/account-security.repository';
import { InvoicesRepository } from '../repositories/invoices.repository';
import { DeliveryAddressesService } from '../shop/services/delivery-addresses.service';

import { accountStanding } from './account-standing.rules';
import type { AccountStanding } from './account-standing.types';

/** Reads stored records of one user in the current tenant; contacts no payment provider and writes nothing. */
@Injectable()
export class CustomerAccountStandingService {
  constructor(
    @Inject(CUSTOMERS) private readonly profiles: CustomersApi,
    private readonly addresses: DeliveryAddressesService,
    private readonly accounts: AccountSecurityRepository,
    private readonly invoices: InvoicesRepository,
    private readonly processors: PaymentProcessorFactory,
  ) {}

  async get(userId: string): Promise<AccountStanding> {
    const [profile, hasDeliveryAddress, account, unusedBackupCodes, openInvoices] = await Promise.all([
      this.profiles.findByUserId(userId),
      this.addresses.isComplete(userId),
      this.accounts.findByUserId(userId),
      this.accounts.countUnusedBackupCodes(userId),
      this.invoices.findOpenOverdueByUserId(userId),
    ]);

    return accountStanding({
      now: new Date(),
      profile,
      profileComplete: this.profiles.isProfileComplete(profile),
      hasDeliveryAddress,
      account,
      unusedBackupCodes,
      openInvoices,
      supportsAutoPayment: this.supportsAutoPayment(),
    });
  }

  private supportsAutoPayment(): boolean {
    try {
      return this.processors
        .getProcessor(process.env.BILLING_DEFAULT_PAYMENT_PROCESSOR ?? 'stripe')
        .supportsAutoPayment();
    } catch {
      return false;
    }
  }
}
