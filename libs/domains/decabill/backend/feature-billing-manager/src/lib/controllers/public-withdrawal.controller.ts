import { Public } from '@forepath/identity/backend';
import { Body, Controller, Get, Post, ServiceUnavailableException } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';

import { ConfirmPublicWithdrawalDto } from '../dto/confirm-public-withdrawal.dto';
import type { PublicWithdrawalAddresseeDto } from '../dto/public-withdrawal-response.dto';
import { RequestPublicWithdrawalDto } from '../dto/request-public-withdrawal.dto';
import { VerifyPublicWithdrawalCodeDto } from '../dto/verify-public-withdrawal-code.dto';
import { PublicWithdrawalService } from '../services/public-withdrawal.service';

/**
 * Unauthenticated: stricter per-client limit than the app default (matching attempts, emailed codes and code guesses;
 * the code itself is additionally limited per request).
 */
export const PUBLIC_WITHDRAWAL_THROTTLE = { default: { limit: 10, ttl: 60_000 } };

@Controller('public/withdrawal')
@Public({
  reason: 'Customers can withdraw without signing in, as the law requires',
  protectedBy: 'one-time code by email and request limit',
})
@Throttle(PUBLIC_WITHDRAWAL_THROTTLE)
export class PublicWithdrawalController {
  constructor(private readonly publicWithdrawalService: PublicWithdrawalService) {}

  @Get('addressee')
  getAddressee(): PublicWithdrawalAddresseeDto {
    try {
      return this.publicWithdrawalService.getAddressee();
    } catch (error) {
      if (error instanceof ServiceUnavailableException) {
        throw error;
      }

      throw new ServiceUnavailableException('Withdrawal addressee information is temporarily unavailable.');
    }
  }

  @Post('request')
  requestWithdrawal(@Body() dto: RequestPublicWithdrawalDto) {
    return this.publicWithdrawalService.requestWithdrawal(dto);
  }

  @Post('verify-code')
  verifyCode(@Body() dto: VerifyPublicWithdrawalCodeDto) {
    return this.publicWithdrawalService.verifyWithdrawalCode(dto);
  }

  @Post('confirm')
  confirmWithdrawal(@Body() dto: ConfirmPublicWithdrawalDto) {
    return this.publicWithdrawalService.confirmWithdrawal(dto);
  }
}
