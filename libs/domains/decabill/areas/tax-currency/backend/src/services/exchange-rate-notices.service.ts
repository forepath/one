import { parseConfiguredTenants } from '@forepath/shared/backend/util-http-context';
import { LiveService } from '@forepath/shared/backend/util-live';
import { Injectable } from '@nestjs/common';

import { TAX_CURRENCY_LIVE } from '../constants/tax-currency-live.constants';

/** Tells the open consoles about new rates. They apply to every tenant. */
@Injectable()
export class ExchangeRateNoticesService {
  constructor(private readonly live: LiveService) {}

  announceChange(): void {
    for (const tenantId of parseConfiguredTenants()) {
      this.live.changed(TAX_CURRENCY_LIVE, { action: 'updated' }, tenantId);
    }
  }
}
