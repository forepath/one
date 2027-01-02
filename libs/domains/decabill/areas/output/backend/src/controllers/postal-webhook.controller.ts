import { Public } from '@forepath/identity/backend';
import { Unprotected } from '@forepath/shared/backend/util-versions';
import {
  BadRequestException,
  Controller,
  HttpCode,
  HttpException,
  Logger,
  NotFoundException,
  Param,
  Post,
  Req,
} from '@nestjs/common';
import type { Request } from 'express';

import { MAX_POSTAL_WEBHOOK_BYTES } from '../constants/letters.constants';
import { LetterStatusService } from '../services/letter-status.service';

interface RawBodyRequest extends Request {
  rawBody?: Buffer;
}

/** Messages of postal services about letters, for example `/api/webhooks/postal/pingen`. */
@Controller('webhooks/postal')
export class PostalWebhookController {
  private readonly logger = new Logger(PostalWebhookController.name);

  constructor(private readonly letters: LetterStatusService) {}

  @Public({ reason: 'The postal service reports the state of letters', protectedBy: 'signature of the sender' })
  @Post(':provider')
  @HttpCode(200)
  @Unprotected('Only takes the state from the postal service, and never an older one')
  async receiveStatus(@Param('provider') provider: string, @Req() req: RawBodyRequest): Promise<{ received: boolean }> {
    if (!/^[a-z0-9_-]{1,64}$/.test(provider)) {
      throw new NotFoundException('Unknown postal provider');
    }

    const raw = Buffer.isBuffer(req.rawBody) ? req.rawBody : Buffer.isBuffer(req.body) ? (req.body as Buffer) : null;

    if (!raw || raw.byteLength === 0 || raw.byteLength > MAX_POSTAL_WEBHOOK_BYTES) {
      throw new BadRequestException('Invalid webhook body');
    }

    try {
      await this.letters.receive(provider, raw.toString('utf8'), req.headers);
    } catch (error) {
      // The postal service tries again later after errors on our side
      const isRejected = error instanceof HttpException && error.getStatus() < 500;

      this.logger[isRejected ? 'warn' : 'error'](`Postal webhook (${provider}) failed: ${(error as Error).message}`);

      throw error;
    }

    return { received: true };
  }
}
