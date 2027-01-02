import { Injectable } from '@nestjs/common';

import { POSTAL_LETTER_STATUSES } from '../../constants/postal-letter.constants';
import { PostalLettersRepository } from '../../repositories/postal-letters.repository';
import type { MetricsCollector } from '../metrics-collector.types';
import { TenantGaugesService } from '../tenant-gauges.service';

@Injectable()
export class LettersMetrics implements MetricsCollector {
  readonly area = 'letters';

  constructor(
    private readonly gauges: TenantGaugesService,
    private readonly postalLettersRepository: PostalLettersRepository,
  ) {}

  async collect(tenantId: string): Promise<void> {
    this.gauges.setStates(
      'decabill.postal.letters',
      tenantId,
      POSTAL_LETTER_STATUSES,
      await this.postalLettersRepository.countByStatus(),
    );
  }
}
