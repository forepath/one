import { OUTPUT_API, type OutputApi } from '@decabill/output-api';
import { PostalLetterStatus } from '@forepath/decabill/backend/util-contributor-host';
import { Inject, Injectable } from '@nestjs/common';

import type { MetricsCollector } from '../metrics-collector.types';
import { TenantGaugesService } from '../tenant-gauges.service';

@Injectable()
export class LettersMetrics implements MetricsCollector {
  readonly area = 'letters';

  constructor(
    private readonly gauges: TenantGaugesService,
    @Inject(OUTPUT_API) private readonly output: OutputApi<Buffer>,
  ) {}

  async collect(tenantId: string): Promise<void> {
    this.gauges.setStates(
      'decabill.postal.letters',
      tenantId,
      Object.values(PostalLetterStatus),
      await this.output.countLetters(),
    );
  }
}
