import type { BuyerProfile, BuyerProfilesApi } from '@decabill/tax-currency-api';
import { Injectable } from '@nestjs/common';

import { CustomerProfilesRepository } from '../repositories/customer-profiles.repository';

/** Tells areas what the VAT of a customer depends on. */
@Injectable()
export class BuyerProfilesService implements BuyerProfilesApi {
  constructor(private readonly profiles: CustomerProfilesRepository) {}

  async findBuyer(userId: string): Promise<BuyerProfile | null> {
    const profile = await this.profiles.findByUserId(userId);

    return (
      profile && {
        country: profile.country,
        customerType: profile.customerType,
        vatId: profile.vatId,
        vatIdValidationStatus: profile.vatIdValidationStatus,
      }
    );
  }
}
