import { VAT_IDS, type VatIdsApi } from '@decabill/tax-currency-api';
import { Inject, Injectable } from '@nestjs/common';

import { UNCHECKED_VAT_ID } from '../constants/profile-fields.constants';
import type { VatIdColumns, VatIdFields } from '../types/vat-id-fields.types';
import { needsVatIdCheck, toVatIdColumns } from '../utils/profile-fields.utils';

/** Checks the VAT ids of customers and suppliers and returns what has to be stored. */
@Injectable()
export class ProfileVatIdsService {
  constructor(@Inject(VAT_IDS) private readonly vatIds: VatIdsApi) {}

  /** `userId` is the account of a customer. Suppliers have none and use the id of their profile. */
  async check(profile: VatIdFields & { id: string }, userId: string): Promise<VatIdColumns> {
    return toVatIdColumns(
      await this.vatIds.validateOnProfileChange({
        profileId: profile.id,
        userId,
        vatId: profile.vatId,
        country: profile.country,
      }),
    );
  }

  /** `null` when the change has nothing to do with the VAT id. */
  async checkAfterChange(
    profile: VatIdFields & { id: string },
    userId: string,
    previous: VatIdFields | null,
    patch: VatIdFields,
  ): Promise<VatIdColumns | null> {
    if (!needsVatIdCheck(profile, previous, patch)) return null;

    if (!profile.vatId) return previous?.vatId ? UNCHECKED_VAT_ID : null;

    return await this.check(profile, userId);
  }

  /** Staff has checked it in another way. */
  confirm(vatId: string | null | undefined): VatIdColumns {
    return toVatIdColumns(this.vatIds.markValidatedByAdmin(vatId));
  }
}
