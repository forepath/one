import { Public } from '@forepath/identity/backend';
import { Controller, Get, Headers, HttpCode, NotFoundException, Param, Post, Res } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Response } from 'express';

import { CloudInitDeliveryService } from '../services/cloud-init-delivery.service';
import {
  CLOUD_INIT_BOOTSTRAP_TOKEN_HEADER,
  CLOUD_INIT_PAYLOADS_PUBLIC_PATH,
} from '../utils/cloud-init/remote-user-data.utils';

/**
 * Unauthenticated (bootstrap token instead, 256 bit, so the limit is not what stops guessing): each booting server
 * needs two requests, and behind a reverse proxy without `TRUST_PROXY` all servers share one client budget.
 */
export const PUBLIC_CLOUD_INIT_PAYLOAD_THROTTLE = { default: { limit: 60, ttl: 60_000 } };

/** Every refusal answers alike, so ids, tokens and payload states cannot be probed. */
const NOT_FOUND_MESSAGE = 'Not found';

/**
 * Remote cloud-init delivery: the bootstrap stub on a new server fetches its user data here and acknowledges it
 * after the checksum matched. Payload content never appears in logs.
 */
@Controller(CLOUD_INIT_PAYLOADS_PUBLIC_PATH)
@Public()
@Throttle(PUBLIC_CLOUD_INIT_PAYLOAD_THROTTLE)
export class PublicCloudInitPayloadsController {
  constructor(private readonly cloudInitDeliveryService: CloudInitDeliveryService) {}

  @Get(':id')
  async fetchPayload(
    @Param('id') id: string,
    @Headers(CLOUD_INIT_BOOTSTRAP_TOKEN_HEADER) token: string | undefined,
    @Res() res: Response,
  ): Promise<void> {
    const content = await this.cloudInitDeliveryService.deliver(id, token);

    if (content === null) {
      throw new NotFoundException(NOT_FOUND_MESSAGE);
    }

    res.setHeader('Cache-Control', 'no-store');
    res.type('text/plain; charset=utf-8').send(content);
  }

  @Post(':id/ack')
  @HttpCode(204)
  async acknowledgePayload(
    @Param('id') id: string,
    @Headers(CLOUD_INIT_BOOTSTRAP_TOKEN_HEADER) token: string | undefined,
  ): Promise<void> {
    if (!(await this.cloudInitDeliveryService.acknowledge(id, token))) {
      throw new NotFoundException(NOT_FOUND_MESSAGE);
    }
  }
}
