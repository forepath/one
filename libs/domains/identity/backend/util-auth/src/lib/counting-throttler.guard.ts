import { recordSharedCounter } from '@forepath/shared/backend/util-otel/metrics';
import { ExecutionContext, Injectable } from '@nestjs/common';
import { ThrottlerGuard, type ThrottlerLimitDetail } from '@nestjs/throttler';

/**
 * Drop-in replacement for `ThrottlerGuard` that counts rejected requests as
 * `rate_limit.rejected_total` on the shared meter (`forepath.shared`, no labels).
 * Throttling behaviour is unchanged; counting is fail-open when OTEL is disabled.
 */
@Injectable()
export class CountingThrottlerGuard extends ThrottlerGuard {
  protected override async throwThrottlingException(
    context: ExecutionContext,
    throttlerLimitDetail: ThrottlerLimitDetail,
  ): Promise<void> {
    recordSharedCounter('rate_limit.rejected_total');
    await super.throwThrottlingException(context, throttlerLimitDetail);
  }
}
