import { CAPABILITIES } from '@decabill/platform-api';
import { defineDecabillArea } from '@forepath/decabill/backend/util-contributor-host';
import { SETTING_GUARD } from '@forepath/settings-api';

import { AccountingCapabilities } from './accounting-capabilities';
import { BooksCurrencyGuard } from './books-currency-guard';
import { DatevCapabilities } from './datev-capabilities';
import { InvoicesCapabilities } from './invoices-capabilities';
import { LettersCapabilities } from './letters-capabilities';

/** What the business areas of this library tell the platform. Each entry moves into the library of its area. */
export const PLATFORM_CONTRIBUTIONS = [
  defineDecabillArea({
    key: 'accounting',
    contributes: [SETTING_GUARD(BooksCurrencyGuard), CAPABILITIES(AccountingCapabilities)],
  }),
  defineDecabillArea({ key: 'datev', contributes: [CAPABILITIES(DatevCapabilities)] }),
  defineDecabillArea({ key: 'invoices', contributes: [CAPABILITIES(InvoicesCapabilities)] }),
  defineDecabillArea({ key: 'letters', contributes: [CAPABILITIES(LettersCapabilities)] }),
];
