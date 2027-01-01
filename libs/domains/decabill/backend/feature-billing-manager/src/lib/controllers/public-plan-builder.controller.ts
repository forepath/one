import { Public } from '@forepath/identity/backend';
import { Body, Controller, Get, Header, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';

import {
  PublicPlanBuilderOptionsQueryDto,
  PublicPlanEstimateRequestDto,
  type PublicPlanBuilderOptionsDto,
  type PublicPlanEstimateDto,
} from '../dto/public-plan-builder.dto';
import { PublicPlanBuilderService } from '../services/public-plan-builder.service';

/** Unauthenticated calculator requests: enough for clicking through a plan, less than the global limit. */
export const PUBLIC_PLAN_BUILDER_THROTTLE = { default: { limit: 60, ttl: 60_000 } };

/** Price calculator of a public plan for websites: its options and the price of a selection. Read only. */
@Controller('public/service-plan-offerings/:planId')
@Public({ reason: 'The website calculates prices', protectedBy: 'only published plans, and request limit' })
@Throttle(PUBLIC_PLAN_BUILDER_THROTTLE)
export class PublicPlanBuilderController {
  constructor(private readonly builder: PublicPlanBuilderService) {}

  @Get('options')
  @Header('Cache-Control', 'no-store')
  async options(
    @Param('planId', new ParseUUIDPipe({ version: '4' })) planId: string,
    @Query() query: PublicPlanBuilderOptionsQueryDto,
  ): Promise<PublicPlanBuilderOptionsDto> {
    return await this.builder.options(planId, { ...query, customerCloud: query.customerCloud === 'true' });
  }

  @Post('estimate')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  async estimate(
    @Param('planId', new ParseUUIDPipe({ version: '4' })) planId: string,
    @Body() dto: PublicPlanEstimateRequestDto,
  ): Promise<PublicPlanEstimateDto> {
    return await this.builder.estimate(planId, dto);
  }
}
