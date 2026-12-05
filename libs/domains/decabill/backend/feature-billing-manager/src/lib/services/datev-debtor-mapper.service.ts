import { Injectable } from '@nestjs/common';

import { DATEV_DEBTOR_ROW_FIELD_COUNT } from '../constants/datev-export.constants';
import type { CustomerProfileEntity } from '../entities/customer-profile.entity';
import { datevFreeText, datevPhone } from '../utils/datev-format.util';

import { DatevDebtorAccountService } from './datev-debtor-account.service';

@Injectable()
export class DatevDebtorMapperService {
  constructor(private readonly debtorAccountService: DatevDebtorAccountService) {}

  mapDebtorRow(profile: CustomerProfileEntity, debtorNumber: number): string[] {
    const fields = Array.from({ length: DATEV_DEBTOR_ROW_FIELD_COUNT }, () => '');

    fields[0] = String(debtorNumber);
    // Customer-entered text: formula-neutralized (the files are also opened in spreadsheet apps).
    fields[1] = datevFreeText(this.debtorAccountService.formatDebtorDisplayName(profile));
    fields[2] = datevFreeText(profile.company?.trim());
    fields[3] = datevFreeText(profile.addressLine1?.trim());
    fields[4] = datevFreeText(profile.addressLine2?.trim());
    fields[5] = datevFreeText(profile.postalCode?.trim());
    fields[6] = datevFreeText(profile.city?.trim());
    fields[7] = datevFreeText(profile.country?.trim());
    fields[8] = datevFreeText(profile.email?.trim());
    fields[9] = datevPhone(profile.phone?.trim());

    return fields;
  }
}
