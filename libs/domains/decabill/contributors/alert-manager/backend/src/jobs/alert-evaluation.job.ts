import type { ContributorJobContext } from '@forepath/decabill/backend/util-contributor-host';
import type { ContributorJobHandler } from '@forepath/shared/backend/util-contributors';
import { Injectable } from '@nestjs/common';

import { AlertEvaluatorService } from '../services/alert-evaluator.service';

/** Checks all alerts of the tenant. */
@Injectable()
export class AlertEvaluationJob implements ContributorJobHandler<ContributorJobContext> {
  constructor(private readonly evaluator: AlertEvaluatorService) {}

  async run({ now }: ContributorJobContext): Promise<void> {
    await this.evaluator.evaluateTenant(now);
  }
}
