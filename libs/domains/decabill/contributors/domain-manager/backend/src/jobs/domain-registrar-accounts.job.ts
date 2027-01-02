import { Injectable } from '@nestjs/common';

import { DomainTldsService } from '../services/domain-tlds.service';

/** Checks balance and access of the operator's registrar accounts. */
@Injectable()
export class DomainRegistrarAccountsJob {
  constructor(private readonly tlds: DomainTldsService) {}

  async run(): Promise<void> {
    await this.tlds.checkAccounts();
  }
}
