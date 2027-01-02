import { attributeOf, child, children, parseXml } from '@forepath/shared/backend/util-safe-xml';

import type { EcbRate } from '../types/exchange-rates.types';

/** Parses `gesmes:Envelope/Cube/Cube[@time]/Cube[@currency,@rate]` (ECB eurofxref format). */
export function parseEcbFeed(xml: string): EcbRate[] {
  const root = parseXml(xml);
  const outer = child(root, 'Cube');
  const out: EcbRate[] = [];

  for (const day of children(outer, 'Cube')) {
    const date = attributeOf(day, 'time');

    if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      continue;
    }

    for (const entry of children(day, 'Cube')) {
      const currency = attributeOf(entry, 'currency')?.toUpperCase();
      const rate = Number(attributeOf(entry, 'rate'));

      if (currency && /^[A-Z]{3}$/.test(currency) && Number.isFinite(rate) && rate > 0) {
        out.push({ currency, date, rate });
      }
    }
  }

  return out;
}
