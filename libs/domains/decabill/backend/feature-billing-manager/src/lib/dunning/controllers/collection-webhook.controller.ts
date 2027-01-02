import { Public } from '@forepath/identity/backend';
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

import { CollectionService } from '../services/collection.service';

interface RawBodyRequest extends Request {
  rawBody?: Buffer;
}

const MAX_WEBHOOK_BODY_BYTES = 256 * 1024;

/**
 * Collection provider webhooks (`/api/webhooks/collection/{provider}`; for providers with an API, loaded via
 * `DYNAMIC_COLLECTION_PROVIDERS`). Public: authenticity is the provider's signature, verified with the secret of the
 * tenant the referenced case belongs to.
 */
@Controller('webhooks/collection')
export class CollectionWebhookController {
  private readonly logger = new Logger(CollectionWebhookController.name);

  constructor(private readonly collection: CollectionService) {}

  @Public({ reason: 'The collection agency reports changes', protectedBy: 'signature of the sender' })
  @Post(':provider')
  @HttpCode(200)
  async handle(@Param('provider') provider: string, @Req() req: RawBodyRequest): Promise<{ received: boolean }> {
    if (!/^[a-z0-9_-]{1,64}$/.test(provider)) {
      throw new NotFoundException('Unknown collection provider');
    }

    const raw = Buffer.isBuffer(req.rawBody) ? req.rawBody : Buffer.isBuffer(req.body) ? (req.body as Buffer) : null;

    if (!raw || raw.byteLength === 0 || raw.byteLength > MAX_WEBHOOK_BODY_BYTES) {
      throw new BadRequestException('Invalid webhook body');
    }

    try {
      await this.collection.handleWebhook(provider, raw.toString('utf8'), req.headers);
    } catch (error) {
      const clientError = error instanceof HttpException && error.getStatus() < 500;

      this.logger[clientError ? 'warn' : 'error'](
        `Collection webhook (${provider}) failed: ${(error as Error).message}`,
      );

      throw error;
    }

    return { received: true };
  }
}
