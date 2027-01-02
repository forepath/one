import type { SettingChange, SettingGuard } from '@forepath/settings-api';
import { Injectable } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';

import {
  AccountingBooksCurrencyService,
  BOOKS_CURRENCY_RELEVANT_SETTINGS,
} from '../accounting/services/accounting-books-currency.service';

/** All tenants keep the same books, so their functional currency has to stay the same. */
@Injectable()
export class BooksCurrencyGuard implements SettingGuard {
  readonly keys = BOOKS_CURRENCY_RELEVANT_SETTINGS;

  constructor(private readonly moduleRef: ModuleRef) {}

  assertChange({ key, level, tenantId, value }: SettingChange): void {
    this.moduleRef
      .get(AccountingBooksCurrencyService, { strict: false })
      .assertSettingChange({ key, level, ...(tenantId ? { tenantId } : {}), value });
  }
}
