import { type ChartTemplate, type ChartTemplateAccount } from '@forepath/decabill/backend/util-contributor-host';

import { ROWS, TAX_CODES } from '../constants/chart-of-accounts.constants';

/** One of the two German charts. Both have the same accounts under different numbers. */
export function buildSkrTemplate(variant: 'SKR03' | 'SKR04'): ChartTemplate {
  const accounts: ChartTemplateAccount[] = ROWS.map(([skr03, skr04, name, type, position, role, auto, eur]) => ({
    number: variant === 'SKR03' ? skr03 : skr04,
    name,
    type,
    ...(role ? { role } : {}),
    statementPosition: position,
    ...(auto ? { automaticTaxCode: auto } : {}),
    ...(eur ? { externalCodes: { cashBasis: eur } } : {}),
  }));

  return {
    key: `DE-${variant}`,
    country: 'DE',
    name: variant === 'SKR03' ? 'DATEV SKR 03 (Prozessgliederung)' : 'DATEV SKR 04 (Abschlussgliederung)',
    description:
      variant === 'SKR03'
        ? 'Standardkontenrahmen 03 – nach dem Prozessgliederungsprinzip (Gemeinschaftskontenrahmen der Industrie).'
        : 'Standardkontenrahmen 04 – nach dem Abschlussgliederungsprinzip (Industriekontenrahmen).',
    accountLength: 4,
    accounts,
    taxCodes: TAX_CODES,
    source:
      'Curated subset of the DATEV standard chart (account numbers per DATEV Kontenrahmen 2026, Dok. 0907817; ' +
      'labels by Decabill). Import the full DATEV chart via Kontenbeschriftungen if needed. A chart change is only ' +
      'possible when a new fiscal year is opened (DATEV Dok. 5301516).',
  };
}
