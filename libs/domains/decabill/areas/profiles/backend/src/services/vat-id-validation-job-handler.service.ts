import { type VatIdsApi, VAT_IDS } from '@decabill/tax-currency-api';
import { Injectable, Logger, Inject } from '@nestjs/common';

import { CustomerProfilesRepository } from '../repositories/customer-profiles.repository';

@Injectable()
export class VatIdValidationJobHandlerService {
  private readonly logger = new Logger(VatIdValidationJobHandlerService.name);

  constructor(
    @Inject(VAT_IDS) private readonly vatIdValidationService: VatIdsApi,
    private readonly customerProfilesRepository: CustomerProfilesRepository,
  ) {}

  async validateVatId(payload: { profileId: string; userId: string; vatId: string }): Promise<void> {
    const result = await this.vatIdValidationService.validateAsync(payload);
    const profile = await this.customerProfilesRepository.getById(payload.profileId);

    await this.customerProfilesRepository.update(profile.id, {
      vatId: result.vatId ?? undefined,
      vatIdValidationStatus: result.status,
      vatIdValidatedAt: result.validatedAt,
      vatIdValidationSource: result.source,
    });
  }
}
