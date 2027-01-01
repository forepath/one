import { ServiceAccess } from '@forepath/identity/backend';
import { Controller, Get, Headers, HttpCode, NotFoundException, Param, Post, Res } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Response } from 'express';

import { ScriptDeliveryService } from '../services/script-delivery.service';
import {
  LEGACY_CLOUD_INIT_PAYLOADS_PUBLIC_PATH,
  SCRIPT_BOOTSTRAP_TOKEN_HEADER,
  SCRIPT_PAYLOADS_PUBLIC_PATH,
} from '../utils/scripts/remote-user-data.utils';

/**
 * Unauthenticated (bootstrap token instead, 256 bit, so the limit is not what stops guessing): each booting server
 * needs two requests, and behind a reverse proxy without `TRUST_PROXY` all servers share one client budget.
 */
export const PUBLIC_SCRIPT_PAYLOAD_THROTTLE = { default: { limit: 60, ttl: 60_000 } };

/** Every refusal answers alike, so ids, tokens and payload states cannot be probed. */
const NOT_FOUND_MESSAGE = 'Not found';

/**
 * Remote cloud-init delivery: the bootstrap stub on a new server fetches its user data here and acknowledges it
 * after the checksum matched. Payload content never appears in logs.
 */
@Controller([SCRIPT_PAYLOADS_PUBLIC_PATH, LEGACY_CLOUD_INIT_PAYLOADS_PUBLIC_PATH])
@ServiceAccess('secret token of the script, for one server')
@Throttle(PUBLIC_SCRIPT_PAYLOAD_THROTTLE)
export class PublicScriptPayloadsController {
  constructor(private readonly scriptDeliveryService: ScriptDeliveryService) {}

  @Get(':id')
  async fetchPayload(
    @Param('id') id: string,
    @Headers(SCRIPT_BOOTSTRAP_TOKEN_HEADER) token: string | undefined,
    @Res() res: Response,
  ): Promise<void> {
    const content = await this.scriptDeliveryService.deliver(id, token);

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
    @Headers(SCRIPT_BOOTSTRAP_TOKEN_HEADER) token: string | undefined,
  ): Promise<void> {
    if (!(await this.scriptDeliveryService.acknowledge(id, token))) {
      throw new NotFoundException(NOT_FOUND_MESSAGE);
    }
  }
}
