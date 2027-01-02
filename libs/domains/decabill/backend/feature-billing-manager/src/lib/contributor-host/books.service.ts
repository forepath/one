import type { BooksApi } from '@decabill/tax-currency-api';
import { Injectable } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';

import { AccountingConfigService } from '../accounting/services/accounting-config.service';

/** Tells areas about the books of the current tenant. */
@Injectable()
export class BooksService implements BooksApi {
  constructor(private readonly moduleRef: ModuleRef) {}

  isEnabled(): boolean {
    return this.config().isEnabled();
  }

  functionalCurrency(): string {
    return this.config().getConfig().functionalCurrency;
  }

  /** Taken when needed: the configuration belongs to the billing module, which itself needs the areas to start. */
  private config(): AccountingConfigService {
    return this.moduleRef.get(AccountingConfigService, { strict: false });
  }
}
