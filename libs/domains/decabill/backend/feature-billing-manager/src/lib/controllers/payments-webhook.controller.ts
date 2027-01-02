import { Public } from '@forepath/identity/backend';
import { Unprotected } from '@forepath/shared/backend/util-versions';
import { BadRequestException, Controller, Headers, Logger, NotFoundException, Param, Post, Req } from '@nestjs/common';
import type { Request } from 'express';

import { PaymentOrchestrationService } from '../services/payment-orchestration.service';

interface RawBodyRequest extends Request {
  rawBody?: Buffer;
}

@Controller('webhooks/payments')
export class PaymentsWebhookController {
  private readonly logger = new Logger(PaymentsWebhookController.name);

  constructor(private readonly payments: PaymentOrchestrationService) {}

  @Public({ reason: 'The payment provider reports payments', protectedBy: 'signature of the sender' })
  @Unprotected('Reports of the payment provider, not an edit of an entry')
  @Post(':processor')
  async handle(
    @Param('processor') processor: string,
    @Headers() headers: Record<string, string | undefined>,
    @Req() req: RawBodyRequest,
  ): Promise<{ received: boolean }> {
    const rawBody =
      req.rawBody ?? (typeof req.body === 'string' ? Buffer.from(req.body) : Buffer.from(JSON.stringify(req.body)));
    const header = this.payments.findWebhookSignatureHeader(processor);

    if (!header) throw new NotFoundException('Unknown payment processor');

    try {
      await this.payments.handleWebhook(processor, rawBody, headers[header]);
    } catch (error) {
      this.logger.warn(`Webhook of ${processor} failed: ${(error as Error).message}`);

      throw new BadRequestException('Webhook processing failed');
    }

    return { received: true };
  }
}
