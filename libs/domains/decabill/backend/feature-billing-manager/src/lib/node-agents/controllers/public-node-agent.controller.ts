import {
  NODE_AGENT_ENROLLMENT_TOKEN_HEADER,
  NODE_AGENT_PUBLIC_PATH,
  type EnrollmentResponse,
} from '@forepath/decabill/shared/util-node-agent-protocol';
import { Public } from '@forepath/identity/backend';
import { Body, Controller, Get, Headers, HttpCode, NotFoundException, Post, Res } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Response } from 'express';

import { NodeAgentBundleService } from '../services/node-agent-bundle.service';
import { NodeAgentEnrollmentService } from '../services/node-agent-enrollment.service';

/**
 * Unauthenticated by design (the enrollment token and the proof of possession authenticate the enroll; the bundle is
 * public code verified by its pinned checksum). Every refusal answers alike.
 */
export const PUBLIC_NODE_AGENT_THROTTLE = { default: { limit: 30, ttl: 60_000 } };

const NOT_FOUND_MESSAGE = 'Not found';

@Controller(NODE_AGENT_PUBLIC_PATH)
@Public()
@Throttle(PUBLIC_NODE_AGENT_THROTTLE)
export class PublicNodeAgentController {
  constructor(
    private readonly enrollment: NodeAgentEnrollmentService,
    private readonly bundles: NodeAgentBundleService,
  ) {}

  @Post('enroll')
  @HttpCode(200)
  async enroll(
    @Headers(NODE_AGENT_ENROLLMENT_TOKEN_HEADER) token: string | undefined,
    @Body() body: unknown,
  ): Promise<EnrollmentResponse> {
    const result = await this.enrollment.enroll(token, body);

    if (!result) throw new NotFoundException(NOT_FOUND_MESSAGE);

    return result;
  }

  @Get('bundle')
  async bundle(@Res() res: Response): Promise<void> {
    const bundle = await this.bundles.get();

    if (!bundle) throw new NotFoundException(NOT_FOUND_MESSAGE);

    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Decabill-Node-Agent-Sha256', bundle.sha256);
    res.setHeader('X-Decabill-Node-Agent-Version', bundle.version);
    res.type('application/javascript').send(bundle.content);
  }
}
