import {
  ensureAdminForForeignRecord,
  getUserFromRequest,
  type RequestWithUser,
} from '@forepath/decabill/backend/util-billing-access';
import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { isAdministrativeRole, RequireScopes, SignedIn } from '@forepath/identity/backend';
import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
} from '@nestjs/common';

import { BackorderCancelDto } from '../dto/backorder-cancel.dto';
import { BackorderResponseDto } from '../dto/backorder-response.dto';
import { BackorderRetryDto } from '../dto/backorder-retry.dto';
import { DunningOrderGateService } from '../dunning/services/dunning-order-gate.service';
import { BackorderStatus } from '../entities/backorder.entity';
import { BACKORDER_RETRY_ENQUEUE, type BackorderRetryEnqueuePort } from '../queue/backorder-retry-enqueue.token';
import { BackordersRepository } from '../repositories/backorders.repository';
import { ServicePlansRepository } from '../repositories/service-plans.repository';
import { BackorderService } from '../services/backorder.service';
import { ServiceSuspensionService } from '../services/service-suspension.service';

/** Largest page of the backorder list. */
const MAX_BACKORDERS_LIMIT = 100;

/** `?status=pending,retrying` → validated statuses (`undefined` = all). */
function parseBackorderStatuses(status?: string): BackorderStatus[] | undefined {
  const values = (status ?? '')
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean);

  if (values.length === 0) return undefined;

  const allowed = new Set<string>(Object.values(BackorderStatus));
  const invalid = values.filter((value) => !allowed.has(value));

  if (invalid.length > 0) {
    throw new BadRequestException(`Unknown backorder status: ${invalid.join(', ')}`);
  }

  return values as BackorderStatus[];
}

@SignedIn()
@Controller('backorders')
export class BackordersController {
  constructor(
    private readonly backorderService: BackorderService,
    private readonly backordersRepository: BackordersRepository,
    private readonly servicePlansRepository: ServicePlansRepository,
    private readonly dunningOrderGate: DunningOrderGateService,
    private readonly serviceSuspension: ServiceSuspensionService,
    @Inject(BACKORDER_RETRY_ENQUEUE)
    private readonly backorderRetryEnqueue: BackorderRetryEnqueuePort,
  ) {}

  @RequireScopes('subscriptions:read')
  @Get()
  async list(
    @Query('limit', new ParseIntPipe({ optional: true })) limit?: number,
    @Query('offset', new ParseIntPipe({ optional: true })) offset?: number,
    @Query('search') search?: string,
    @Req() req?: RequestWithUser,
    @Query('status') status?: string,
  ): Promise<BackorderResponseDto[]> {
    const userInfo = getUserFromRequest(req || ({} as RequestWithUser));

    if (!userInfo.userId) {
      throw new BadRequestException('User not authenticated');
    }

    const rows = await this.backorderService.listForUser(
      userInfo.userId,
      Math.min(Math.max(limit ?? 10, 1), MAX_BACKORDERS_LIMIT),
      Math.max(offset ?? 0, 0),
      search,
      parseBackorderStatuses(status),
    );

    return await this.backorderService.mapManyToResponses(rows);
  }

  @RequireScopes('subscriptions:write')
  @Post(':id/retry')
  async retry(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() _dto: BackorderRetryDto,
    @Req() req?: RequestWithUser,
  ): Promise<BackorderResponseDto> {
    const userInfo = getUserFromRequest(req || ({} as RequestWithUser));

    if (!userInfo.userId) {
      throw new BadRequestException('User not authenticated');
    }

    const backorder = await this.backordersRepository.findByIdOrThrow(id);

    if (backorder.userId !== userInfo.userId) {
      ensureAdminForForeignRecord(userInfo, 'subscriptions:admin');
    }

    // Admins and managers fulfil inline (also for deactivated plans); the atomic claim in `retry` still prevents a
    // double fulfilment when the retry job runs at the same time.
    if (isAdministrativeRole(userInfo.userRole)) {
      const row = await this.backorderService.retry(id, { allowInactivePlan: true });

      return await this.backorderService.mapToResponse(row);
    }

    return await this.queueCustomerRetry(backorder.id, userInfo.userId, backorder.planId);
  }

  /**
   * Customer retry: the same order checks as a new order (dunning order block, suspended services, plan still
   * offered), then the backorder is queued for the backorder retry job instead of provisioning inside the request.
   * Responds with the backorder in `retrying`; the job fulfils it (or keeps it open when still unavailable).
   */
  private async queueCustomerRetry(id: string, userId: string, planId: string): Promise<BackorderResponseDto> {
    await this.dunningOrderGate.assertCustomerMayOrder(userId);
    await this.serviceSuspension.assertCustomerHasNoSuspendedService(userId);

    const plan = await this.servicePlansRepository.findById(planId);

    if (!plan?.isActive) {
      throw new BadRequestException('This plan is no longer available for ordering');
    }

    if (!(await this.backordersRepository.markQueuedForRetry(id))) {
      const current = await this.backordersRepository.findByIdOrThrow(id);

      if (current.status === BackorderStatus.FULFILLING) {
        throw new ConflictException('This backorder is already being fulfilled');
      }

      throw new BadRequestException('Only pending backorders can be retried');
    }

    await this.backorderRetryEnqueue.enqueueRetry({ tenantId: getRequiredTenantId(), backorderId: id });

    return await this.backorderService.mapToResponse(await this.backordersRepository.findByIdOrThrow(id));
  }

  @RequireScopes('subscriptions:write')
  @Post(':id/cancel')
  @HttpCode(HttpStatus.OK)
  async cancel(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() _dto: BackorderCancelDto,
    @Req() req?: RequestWithUser,
  ): Promise<BackorderResponseDto> {
    const userInfo = getUserFromRequest(req || ({} as RequestWithUser));

    if (!userInfo.userId) {
      throw new BadRequestException('User not authenticated');
    }

    const backorder = await this.backordersRepository.findByIdOrThrow(id);

    if (backorder.userId !== userInfo.userId) {
      ensureAdminForForeignRecord(userInfo, 'subscriptions:admin');
    }

    const row = await this.backorderService.cancel(id);

    return await this.backorderService.mapToResponse(row);
  }
}
