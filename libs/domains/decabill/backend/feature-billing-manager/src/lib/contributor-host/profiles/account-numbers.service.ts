import type { AccountNumbersApi } from '@decabill/profiles-api';
import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { Injectable } from '@nestjs/common';

import { DatevCreditorAccountsRepository } from '../../repositories/datev-creditor-accounts.repository';
import { DatevDebtorAccountsRepository } from '../../repositories/datev-debtor-accounts.repository';

/** Numbers of customers and suppliers in DATEV. */
@Injectable()
export class AccountNumbersService implements AccountNumbersApi {
  constructor(
    private readonly debtors: DatevDebtorAccountsRepository,
    private readonly creditors: DatevCreditorAccountsRepository,
  ) {}

  async findDebtorNumber(userId: string): Promise<number | null> {
    return (await this.debtors.findByTenantAndUserId(getRequiredTenantId(), userId))?.debtorNumber ?? null;
  }

  async findCreditorNumber(supplierId: string): Promise<number | null> {
    return (await this.creditors.findByTenantAndSupplierId(getRequiredTenantId(), supplierId))?.creditorNumber ?? null;
  }
}
