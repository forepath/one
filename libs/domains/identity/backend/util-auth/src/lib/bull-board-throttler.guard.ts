import { ExecutionContext, Injectable } from '@nestjs/common';

import { isBullBoardRequestPath } from './bull-board-request-path';
import { CountingThrottlerGuard } from './counting-throttler.guard';
import { getHttpRequestPath } from './http-request-path.util';
import { isOtelMetricsRequestPath } from './otel-metrics-request-path';

/** Skips rate limiting on Bull Board and OTEL metrics routes; counts rejections like `CountingThrottlerGuard`. */
@Injectable()
export class BullBoardSkippingThrottlerGuard extends CountingThrottlerGuard {
  protected override async shouldSkip(context: ExecutionContext): Promise<boolean> {
    const path = getHttpRequestPath(context);

    if (isBullBoardRequestPath(path) || isOtelMetricsRequestPath(path)) {
      return true;
    }

    return super.shouldSkip(context);
  }
}
