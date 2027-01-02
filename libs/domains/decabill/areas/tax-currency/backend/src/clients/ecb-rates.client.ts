import type { SettingsOf } from '@forepath/shared/backend/util-settings-overrides';
import { Inject, Injectable } from '@nestjs/common';

import { ECB_DAILY_FEED, ECB_HISTORY_FEED } from '../constants/exchange-rates.constants';
import { TAX_CURRENCY_SETTINGS } from '../constants/tax-currency.settings';
import type { EcbRate } from '../types/exchange-rates.types';
import { parseEcbFeed } from '../utils/ecb-feed.utils';

const MAX_FEED_BYTES = 256 * 1024;
const MAX_HISTORY_FEED_BYTES = 2 * 1024 * 1024;
const TIMEOUT_MS = 15_000;

/** Reference rates of the European Central Bank. */
@Injectable()
export class EcbRatesClient {
  constructor(
    @Inject(TAX_CURRENCY_SETTINGS.token) private readonly settings: SettingsOf<typeof TAX_CURRENCY_SETTINGS>,
  ) {}

  /** Rates of the last day, or of the last 90 days with `withHistory` when the address is the usual feed. */
  async fetchRates(withHistory: boolean): Promise<EcbRate[]> {
    const daily = this.settings.ecbRatesUrl;

    return withHistory && daily.endsWith(`/${ECB_DAILY_FEED}`)
      ? await this.load(daily.slice(0, -ECB_DAILY_FEED.length) + ECB_HISTORY_FEED, MAX_HISTORY_FEED_BYTES)
      : await this.load(daily, MAX_FEED_BYTES);
  }

  private async load(url: string, maxBytes: number): Promise<EcbRate[]> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);

    try {
      const response = await fetch(url, { signal: controller.signal, redirect: 'error' });

      if (!response.ok) throw new Error(`ECB feed returned HTTP ${response.status}`);

      if (Number(response.headers.get('content-length') ?? 0) > maxBytes) throw new Error('ECB feed too large');

      const body = Buffer.from(await response.arrayBuffer());

      if (body.length > maxBytes) throw new Error('ECB feed too large');

      return parseEcbFeed(body.toString('utf8'));
    } finally {
      clearTimeout(timer);
    }
  }
}
