import { getUserFromRequest, type RequestWithUser } from '@forepath/decabill/backend/util-billing-access';
import { RequireScopes, SignedIn } from '@forepath/identity/backend';
import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  Req,
} from '@nestjs/common';

import { CancelSubscriptionDto } from '../dto/cancel-subscription.dto';
import { ConfigChangeEligibilityDto, ConfigChangePreviewResponseDto } from '../dto/config-change-preview-response.dto';
import { ConfigChangeRequestDto } from '../dto/config-change-request.dto';
import { ConfigChangeResponseDto } from '../dto/config-change-response.dto';
import { CreateSubscriptionDto } from '../dto/create-subscription.dto';
import { UpdateDocumentReferencesDto } from '../dto/customer-reference.dto';
import { CustomerServiceListDto } from '../dto/customer-service.dto';
import { SubscriptionMeterHistoryDto } from '../dto/meter-history.dto';
import { SubscriptionMeterSummaryDto } from '../dto/meter-response.dto';
import { ResumeSubscriptionDto } from '../dto/resume-subscription.dto';
import { SubscriptionMeterHistoryQueryDto } from '../dto/subscription-meter-history-query.dto';
import { SubscriptionResponseDto } from '../dto/subscription-response.dto';
import { SubscriptionsSummaryResponseDto } from '../dto/subscriptions-summary-response.dto';
import { WithdrawSubscriptionDto } from '../dto/withdraw-subscription.dto';
import { DunningOrderGateService } from '../dunning/services/dunning-order-gate.service';
import { CustomerReferencesService } from '../services/customer-references.service';
import { CustomerServicesService } from '../services/customer-services.service';
import { MeterBillingService } from '../services/meter-billing.service';
import { ServiceSuspensionService } from '../services/service-suspension.service';
import { SubscriptionConfigChangeService } from '../services/subscription-config-change.service';
import { SubscriptionReferencesService } from '../services/subscription-references.service';
import { SubscriptionService } from '../services/subscription.service';
import { customerReferencesFromPayload } from '../utils/customer-reference.utils';
import { assertDomainOrderConfirmed } from '../utils/domain-plan.utils';
import { parseMeterHistoryDateRange } from '../utils/meter-history-date.util';

@SignedIn()
@Controller('subscriptions')
export class SubscriptionsController {
  constructor(
    private readonly subscriptionService: SubscriptionService,
    private readonly subscriptionConfigChangeService: SubscriptionConfigChangeService,
    private readonly meterBillingService: MeterBillingService,
    private readonly serviceSuspension: ServiceSuspensionService,
    private readonly dunningOrderGate: DunningOrderGateService,
    private readonly subscriptionReferences: SubscriptionReferencesService,
    private readonly customerReferences: CustomerReferencesService,
    private readonly customerServices: CustomerServicesService,
  ) {}

  /**
   * Customer subscription actions: ownership first (no existence leak), then no actions while suspended. Cancelling and
   * withdrawing stay possible (contract rights, e.g. the cancellation button duty); everything else is blocked.
   */
  private async assertMayAct(subscriptionId: string, userId: string): Promise<void> {
    await this.subscriptionService.getSubscription(subscriptionId, userId);
    await this.serviceSuspension.assertSubscriptionNotSuspended(subscriptionId);
  }

  @RequireScopes('subscriptions:write')
  @Post()
  async create(@Body() dto: CreateSubscriptionDto, @Req() req?: RequestWithUser): Promise<SubscriptionResponseDto> {
    const userInfo = getUserFromRequest(req || ({} as RequestWithUser));

    if (!userInfo.userId) {
      throw new BadRequestException('User not authenticated');
    }

    await this.dunningOrderGate.assertCustomerMayOrder(userInfo.userId);

    if (await this.subscriptionService.isDomainPlan(dto.planId)) assertDomainOrderConfirmed(dto.confirmDomainOrder);

    const customerReferences = customerReferencesFromPayload(dto.customerReferences);

    await this.customerReferences.assertOrderReferenceForCustomer(userInfo.userId, customerReferences);

    const subscription = await this.subscriptionService.createSubscription(
      userInfo.userId,
      dto.planId,
      dto.requestedConfig,
      dto.autoBackorder ?? false,
      dto.promotionCode,
      dto.promotionBenefitStartsAt,
      dto.addonIds,
      dto.addonConfigs,
      dto.deliveryAddressId,
      customerReferences,
    );

    return (await this.subscriptionService.mapManyToResponses([subscription]))[0];
  }

  @RequireScopes('subscriptions:read')
  @Get()
  async list(
    @Query('limit', new ParseIntPipe({ optional: true })) limit?: number,
    @Query('offset', new ParseIntPipe({ optional: true })) offset?: number,
    @Query('search') search?: string,
    @Req() req?: RequestWithUser,
  ): Promise<SubscriptionResponseDto[]> {
    const userInfo = getUserFromRequest(req || ({} as RequestWithUser));

    if (!userInfo.userId) {
      throw new BadRequestException('User not authenticated');
    }

    const rows = await this.subscriptionService.listSubscriptions(userInfo.userId, limit ?? 10, offset ?? 0, search);

    return await this.subscriptionService.mapManyToResponses(rows);
  }

  @RequireScopes('subscriptions:read')
  @Get('summary')
  async getSummary(@Req() req?: RequestWithUser): Promise<SubscriptionsSummaryResponseDto> {
    const userInfo = getUserFromRequest(req || ({} as RequestWithUser));

    if (!userInfo.userId) {
      throw new BadRequestException('User not authenticated');
    }

    return await this.subscriptionService.getSubscriptionsSummary(userInfo.userId);
  }

  /** The caller's services with their last known state (console sidebar); never waits for a provider. */
  @RequireScopes('subscriptions:read')
  @Get('services')
  async listServices(
    @Query('limit', new ParseIntPipe({ optional: true })) limit?: number,
    @Query('offset', new ParseIntPipe({ optional: true })) offset?: number,
    @Query('aroundItemId', new ParseUUIDPipe({ version: '4', optional: true })) aroundItemId?: string,
    @Req() req?: RequestWithUser,
  ): Promise<CustomerServiceListDto> {
    const userInfo = getUserFromRequest(req || ({} as RequestWithUser));

    if (!userInfo.userId) {
      throw new BadRequestException('User not authenticated');
    }

    return await this.customerServices.list(userInfo.userId, { limit, offset, aroundItemId });
  }

  @RequireScopes('subscriptions:read')
  @Get(':id/meters/history')
  async getMeterHistory(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Query() query: SubscriptionMeterHistoryQueryDto,
    @Req() req?: RequestWithUser,
  ): Promise<SubscriptionMeterHistoryDto> {
    const userInfo = getUserFromRequest(req || ({} as RequestWithUser));

    if (!userInfo.userId) {
      throw new BadRequestException('User not authenticated');
    }

    const subscription = await this.subscriptionService.getSubscription(id, userInfo.userId);
    const groupBy = query.groupBy ?? 'day';
    const { fromDate, toDate } = parseMeterHistoryDateRange(query.from, query.to, groupBy);

    return await this.meterBillingService.buildSubscriptionMeterHistory({
      subscription,
      from: fromDate,
      to: toDate,
      groupBy,
    });
  }

  @RequireScopes('subscriptions:read')
  @Get(':id/meters')
  async listMeters(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Req() req?: RequestWithUser,
  ): Promise<SubscriptionMeterSummaryDto[]> {
    const userInfo = getUserFromRequest(req || ({} as RequestWithUser));

    if (!userInfo.userId) {
      throw new BadRequestException('User not authenticated');
    }

    const subscription = await this.subscriptionService.getSubscription(id, userInfo.userId);

    return await this.meterBillingService.buildSubscriptionMeterSummaries({
      subscription,
      periodStart: subscription.currentPeriodStart,
      periodEnd: subscription.currentPeriodEnd,
    });
  }

  @RequireScopes('subscriptions:read')
  @Get(':id')
  async get(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Req() req?: RequestWithUser,
  ): Promise<SubscriptionResponseDto> {
    const userInfo = getUserFromRequest(req || ({} as RequestWithUser));

    if (!userInfo.userId) {
      throw new BadRequestException('User not authenticated');
    }

    const row = await this.subscriptionService.getSubscription(id, userInfo.userId);

    return (await this.subscriptionService.mapManyToResponses([row]))[0];
  }

  @RequireScopes('subscriptions:write')
  @Post(':id/cancel')
  async cancel(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() _dto: CancelSubscriptionDto,
    @Req() req?: RequestWithUser,
  ): Promise<SubscriptionResponseDto> {
    const userInfo = getUserFromRequest(req || ({} as RequestWithUser));

    if (!userInfo.userId) {
      throw new BadRequestException('User not authenticated');
    }

    const row = await this.subscriptionService.cancelSubscription(id, userInfo.userId);

    return (await this.subscriptionService.mapManyToResponses([row]))[0];
  }

  @RequireScopes('subscriptions:write')
  @Post(':id/withdraw')
  async withdraw(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() _dto: WithdrawSubscriptionDto,
    @Req() req?: RequestWithUser,
  ): Promise<SubscriptionResponseDto> {
    const userInfo = getUserFromRequest(req || ({} as RequestWithUser));

    if (!userInfo.userId) {
      throw new BadRequestException('User not authenticated');
    }

    const { subscription, withdrawalResult } = await this.subscriptionService.withdrawSubscription(id, userInfo.userId);
    const [mapped] = await this.subscriptionService.mapManyToResponses([subscription]);

    return { ...mapped, withdrawalResult };
  }

  /** The caller's references for the subscription's future invoices (e.g. a new purchase order number). */
  @RequireScopes('subscriptions:write')
  @Put(':id/references')
  async updateReferences(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() dto: UpdateDocumentReferencesDto,
    @Req() req?: RequestWithUser,
  ): Promise<SubscriptionResponseDto> {
    const userInfo = getUserFromRequest(req || ({} as RequestWithUser));

    if (!userInfo.userId) {
      throw new BadRequestException('User not authenticated');
    }

    const row = await this.subscriptionReferences.update(
      id,
      dto.customerReferences,
      { userId: userInfo.userId, isAdmin: false },
      userInfo.userId,
    );

    return (await this.subscriptionService.mapManyToResponses([row]))[0];
  }

  @RequireScopes('subscriptions:write')
  @Post(':id/resume')
  async resume(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() _dto: ResumeSubscriptionDto,
    @Req() req?: RequestWithUser,
  ): Promise<SubscriptionResponseDto> {
    const userInfo = getUserFromRequest(req || ({} as RequestWithUser));

    if (!userInfo.userId) {
      throw new BadRequestException('User not authenticated');
    }

    await this.assertMayAct(id, userInfo.userId);

    const row = await this.subscriptionService.resumeSubscription(id, userInfo.userId);

    return (await this.subscriptionService.mapManyToResponses([row]))[0];
  }

  @RequireScopes('subscriptions:read')
  @Post(':id/config-change/preview')
  async previewConfigChange(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() dto: ConfigChangeRequestDto,
    @Req() req?: RequestWithUser,
  ): Promise<ConfigChangePreviewResponseDto> {
    const userInfo = getUserFromRequest(req || ({} as RequestWithUser));

    if (!userInfo.userId) {
      throw new BadRequestException('User not authenticated');
    }

    return await this.subscriptionConfigChangeService.preview(id, userInfo.userId, dto);
  }

  @RequireScopes('subscriptions:write')
  @Post(':id/config-change')
  async requestConfigChange(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() dto: ConfigChangeRequestDto,
    @Req() req?: RequestWithUser,
  ): Promise<ConfigChangeResponseDto> {
    const userInfo = getUserFromRequest(req || ({} as RequestWithUser));

    if (!userInfo.userId) {
      throw new BadRequestException('User not authenticated');
    }

    await this.assertMayAct(id, userInfo.userId);
    await this.dunningOrderGate.assertCustomerMayOrder(userInfo.userId);

    return await this.subscriptionConfigChangeService.submit(id, userInfo.userId, dto);
  }

  @RequireScopes('subscriptions:read')
  @Get(':id/config-change/eligibility')
  async getConfigChangeEligibility(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Req() req?: RequestWithUser,
  ): Promise<ConfigChangeEligibilityDto> {
    const userInfo = getUserFromRequest(req || ({} as RequestWithUser));

    if (!userInfo.userId) {
      throw new BadRequestException('User not authenticated');
    }

    return await this.subscriptionConfigChangeService.getEligibility(id, userInfo.userId);
  }
}
