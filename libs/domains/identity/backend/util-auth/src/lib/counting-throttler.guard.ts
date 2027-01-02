import { getExchangedPatUserId, getInternalMcpUserId } from '@forepath/shared/backend/util-access';
import { isMcpRequestPath } from '@forepath/shared/backend/util-http-context';
import { recordSharedCounter } from '@forepath/shared/backend/util-otel/metrics';
import { ExecutionContext, Injectable } from '@nestjs/common';
import { ThrottlerGuard, type ThrottlerLimitDetail } from '@nestjs/throttler';

/**
 * Drop-in replacement for `ThrottlerGuard` that counts rejected requests as
 * `rate_limit.rejected_total` on the shared meter (`forepath.shared`, no labels).
 * MCP requests are counted per user instead of per address (hosted AI clients share addresses, and
 * the calls the MCP server makes to its own API carry the caller's address; counting per token would let a user multiply every limit with more tokens). Otherwise throttling is unchanged;
 * counting is fail-open when OTEL is disabled.
 */
@Injectable()
export class CountingThrottlerGuard extends ThrottlerGuard {
  protected override async getTracker(req: Record<string, unknown>): Promise<string> {
    const internalUserId = getInternalMcpUserId(req);

    if (internalUserId) {
      return `mcp:${internalUserId}`;
    }

    const url = req['originalUrl'] ?? req['url'];
    // Only set for tokens that were verified, so a caller cannot pick a fresh counter with an invented token.
    const userId = getExchangedPatUserId(req);

    if (userId && typeof url === 'string' && isMcpRequestPath(url)) {
      return `mcp:${userId}`;
    }

    return super.getTracker(req);
  }

  protected override async throwThrottlingException(
    context: ExecutionContext,
    throttlerLimitDetail: ThrottlerLimitDetail,
  ): Promise<void> {
    recordSharedCounter('rate_limit.rejected_total');
    await super.throwThrottlingException(context, throttlerLimitDetail);
  }
}
