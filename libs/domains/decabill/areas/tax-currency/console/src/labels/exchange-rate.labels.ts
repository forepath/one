import type { ExchangeRateSource } from '@decabill/tax-currency-api';

export function describeRateSource(source: ExchangeRateSource): string {
  return source === 'ecb' ? 'ECB' : $localize`:@@tax-currency-sourceManual:Manual`;
}
