import { Injectable } from '@nestjs/common';

import { DomainTldsService } from '../services/domain-tlds.service';

/** Reads the price lists of the registrars once they are older than a day. */
@Injectable()
export class DomainPriceListsJob {
  constructor(private readonly tlds: DomainTldsService) {}

  async run(): Promise<void> {
    await this.tlds.refreshDue();
  }
}
