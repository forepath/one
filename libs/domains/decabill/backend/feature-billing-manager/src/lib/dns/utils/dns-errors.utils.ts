import { BadGatewayException, BadRequestException, HttpException, ServiceUnavailableException } from '@nestjs/common';

import { DnsProviderError } from '../providers/dns-provider.interface';

/**
 * Maps provider failures onto HTTP errors: transient ones → 503, provider rejections → 400 (message from the
 * provider, credential-free), everything else → 502 without details.
 */
export function toDnsHttpException(error: unknown): HttpException {
  if (error instanceof HttpException) {
    return error;
  }

  if (error instanceof DnsProviderError) {
    if (error.retryable) {
      return new ServiceUnavailableException('The DNS provider is temporarily unavailable, please retry');
    }

    return new BadRequestException(error.message);
  }

  return new BadGatewayException('The DNS provider request failed');
}
