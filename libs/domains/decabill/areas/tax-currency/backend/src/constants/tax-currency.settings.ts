import { defineSettings } from '@forepath/shared/backend/util-settings-overrides';
import { DEFAULT_CURRENCY, KNOWN_CURRENCY_CODES } from '@forepath/shared/shared/util-currency';

import { ECB_RATES_URL } from './exchange-rates.constants';

const FX_SOURCES = ['ecb', 'manual'] as const;
const OSS_THRESHOLD_EUR = 10_000;
/** A value outside the limits of the settings page still counts when it comes from the environment. */
const readRate =
  (fallback: number) =>
  (raw: string | undefined): number => {
    const rate = Number(raw);

    return Number.isFinite(rate) && rate >= 0 ? rate : fallback;
  };
/** Also accepts `1`. */
const readSwitch = (raw: string | undefined): boolean => ['true', '1'].includes(raw?.toLowerCase() ?? '');

export const TAX_CURRENCY_SETTINGS = defineSettings('tax-currency', {
  /** Read as it is: an unknown code still counts as another currency than EUR when the rates are fetched. */
  defaultCurrency: {
    env: 'BILLING_DEFAULT_CURRENCY',
    type: 'enum',
    category: 'documents',
    scope: 'tenant',
    options: KNOWN_CURRENCY_CODES,
    default: DEFAULT_CURRENCY,
    parse: (raw) => raw ?? DEFAULT_CURRENCY,
    description: 'Currency of customers who have not chosen one.',
  },
  standardRate: {
    env: 'BILLING_TAX_RATE_STANDARD',
    type: 'number',
    category: 'tax',
    scope: 'tenant',
    min: 0,
    max: 100,
    default: '19',
    parse: readRate(19),
    description: 'VAT rate in percent for countries that are not in the table of EU rates.',
  },
  reducedRate: {
    env: 'BILLING_TAX_RATE_REDUCED',
    type: 'number',
    category: 'tax',
    scope: 'tenant',
    min: 0,
    max: 100,
    default: '7',
    parse: readRate(7),
    description: 'Reduced VAT rate in percent for countries that are not in the table of EU rates.',
  },
  ossRegistered: {
    env: 'BILLING_OSS_REGISTERED',
    type: 'boolean',
    category: 'tax',
    scope: 'tenant',
    default: 'false',
    parse: readSwitch,
    description: 'Charges the VAT of the customer country to consumers in the EU, whatever the sales of the year are.',
  },
  ossThresholdEur: {
    env: 'BILLING_OSS_THRESHOLD_EUR',
    type: 'number',
    category: 'tax',
    scope: 'tenant',
    min: 0,
    default: String(OSS_THRESHOLD_EUR),
    parse: (raw) => (Number.isFinite(Number(raw)) && Number(raw) > 0 ? Number(raw) : OSS_THRESHOLD_EUR),
    description:
      'Cross-border sales to consumers in the EU per year from which the VAT of the customer country applies.',
  },
  chargeVatAsNonEuIssuer: {
    env: 'BILLING_NON_EU_ISSUER_EU_B2B_CHARGE_VAT',
    type: 'boolean',
    category: 'tax',
    scope: 'tenant',
    default: 'false',
    parse: readSwitch,
    description: 'Charges VAT to companies in the EU although the issuer is outside the EU.',
  },
  fxSource: {
    env: 'BILLING_ACCOUNTING_FX_SOURCE',
    type: 'enum',
    category: 'accounting',
    options: FX_SOURCES,
    default: 'ecb',
    parse: (raw) => FX_SOURCES.find((source) => source === raw?.toLowerCase()) ?? 'ecb',
    description: 'Where exchange rates come from: the European Central Bank, or only the rates set by hand.',
  },
  ecbRatesUrl: {
    env: 'BILLING_ACCOUNTING_ECB_RATES_URL',
    type: 'url',
    category: 'accounting',
    httpsOnly: true,
    parse: (raw) => (raw && /^https:\/\/[a-z0-9.-]+(:\d+)?\//i.test(raw) ? raw : ECB_RATES_URL),
    description: 'Address of the daily reference rates of the European Central Bank.',
  },
  /** The schedule of the job reads the value itself. */
  fxCron: {
    env: 'BILLING_ACCOUNTING_FX_CRON',
    type: 'cron',
    category: 'accounting',
    default: '30 16 * * 1-5',
    restartRequired: true,
    description: 'When the reference rates are fetched.',
  },
});
