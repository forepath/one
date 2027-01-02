import {
  type CatalogPriceTargetType,
  catalogPriceDecimals,
  type CurrencyPrice,
  type CurrencyPricingApi,
  type EurLimitsApi,
  roundToDecimals,
} from '@decabill/tax-currency-api';
import { CurrencyPriceUnavailableException } from '@forepath/decabill/backend/util-contributor-host';
import { currencyMinorUnits } from '@forepath/shared/shared/util-currency';

import { unconvertedEurLimits } from '../utils/unconverted-eur-limits.utils';

interface PriceTable {
  findForTargets: (...args: never[]) => Promise<unknown>;
}

interface Rates {
  findRate: (...args: never[]) => Promise<unknown>;
}

type PriceRow = { targetId: string; amount: string };
type Rate = { rate: number; rateDate: string };
type Read<T> = (...args: unknown[]) => Promise<T>;

/** Prices as the area offers them: an explicit one of `table` wins, others come from EUR at the rate of `fx`. */
export function currencyPricingOf(table: PriceTable, fx: Rates): CurrencyPricingApi {
  const findRows = table.findForTargets as unknown as Read<PriceRow[]>;
  const findRate = fx.findRate as unknown as Read<Rate | null>;
  const derive = async (
    amount: number,
    currency: string,
    decimals: number,
    options: { date?: Date | string; manager?: unknown } = {},
  ): Promise<CurrencyPrice | null> => {
    const day = new Date(options.date ?? Date.now()).toISOString().slice(0, 10);
    const found = await findRate(currency, day, 'EUR', options.manager);

    return (
      found && {
        amount: roundToDecimals(amount * found.rate, decimals),
        currency,
        source: 'derived',
        rate: found.rate,
        rateDate: found.rateDate,
      }
    );
  };
  const priceMany = async (
    type: CatalogPriceTargetType,
    items: { targetId: string | null; eurAmount: number }[],
    code: string | null | undefined,
    options: { date?: Date | string; manager?: unknown; allowMissing?: boolean } = {},
  ): Promise<(CurrencyPrice | null)[]> => {
    const currency = (code ?? 'EUR').toUpperCase();

    if (currency === 'EUR') return items.map(({ eurAmount }) => ({ amount: eurAmount, currency, source: 'eur' }));

    const ids = items.flatMap(({ targetId }) => targetId ?? []);
    const rows = await findRows(type, ids, currency, options.manager);

    return await Promise.all(
      items.map(async ({ targetId, eurAmount }) => {
        const row = rows.find((entry) => entry.targetId === targetId);

        if (row) return { amount: Number(row.amount), currency, source: 'explicit' as const };

        const price = await derive(eurAmount, currency, catalogPriceDecimals(type, currency), options);

        if (!price && !options.allowMissing) throw new CurrencyPriceUnavailableException(currency, 'today');

        return price;
      }),
    );
  };

  return {
    priceMany: priceMany as CurrencyPricingApi['priceMany'],
    price: async (type, targetId, eurAmount, currency, options) =>
      (await priceMany(type, [{ targetId, eurAmount }], currency, options))[0] as CurrencyPrice,
    convert: () => Promise.reject(new Error('not part of this test')),
    deriveFromEur: async (amount, code, options) => {
      const currency = (code ?? 'EUR').toUpperCase();

      if (currency === 'EUR') return { amount, currency, source: 'eur' };

      const price = await derive(amount, currency, options?.decimals ?? currencyMinorUnits(currency), options);

      if (!price) throw new CurrencyPriceUnavailableException(currency, 'today');

      return price;
    },
  };
}

/** Limits as the area offers them, with the rates of `fx`. */
export function eurLimitsOf(fx: Rates): EurLimitsApi {
  const findRate = fx.findRate as unknown as Read<Rate | null>;
  const loaded = new Map<string, number>();
  const load = async (currency: string | null | undefined): Promise<number> => {
    if (!currency || currency === 'EUR') return 1;

    const rate = (await findRate(currency, new Date().toISOString().slice(0, 10), 'EUR'))?.rate ?? 1;

    loaded.set(currency, rate);

    return rate;
  };
  const inEur = (amount: number, rate: number): number => Math.round((Number(amount) / rate) * 100) / 100;

  return {
    ...unconvertedEurLimits,
    prime: async (currencies) => void (await Promise.all([...currencies].map(load))),
    toEurForComparison: async (amount, currency) => inEur(amount, await load(currency)),
    meetsMinCheckoutPayment: async (amount, currency) => inEur(amount, await load(currency)) >= 1,
    meetsMinCheckoutPaymentSync: (amount, currency) => inEur(amount, loaded.get(currency ?? '') ?? 1) >= 1,
    minCheckoutPaymentIn: async (currency) => Math.ceil((await load(currency)) * 100 - 1e-6) / 100,
    eurToCurrency: async (amount, currency, date, manager) => {
      if (!currency || currency === 'EUR') return amount;

      const found = await findRate(currency, date, 'EUR', manager);

      return found && roundToDecimals(amount * found.rate, currencyMinorUnits(currency));
    },
  };
}
