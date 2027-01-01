import {
  canSeeInternalCosts,
  getUserFromRequest,
  type RequestWithUser,
} from '@forepath/decabill/backend/util-billing-access';
import { RequireScopes, UserRole, UsersRoles } from '@forepath/identity/backend';
import { attachmentDisposition } from '@forepath/shared/backend/util-security';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  Optional,
  Req,
  StreamableFile,
} from '@nestjs/common';

import type { BillingNotificationEventType } from '../../notifications/billing-notification.events';
import { BillingNotificationPublisher } from '../../notifications/billing-notification.publisher';
import { TenantsGlobalViewsConfigService } from '../../services/tenants-global-views-config.service';
import { SpoolDownloadService } from '../../spooler/spool-download.service';
import { mapSpoolJob, type SpoolJobResponseDto } from '../../spooler/spooler.dto';
import { CostCenterAllocationTrigger } from '../constants/cost-center.constants';
import {
  CostCenterAllocationKeyDto,
  CostCenterAllocationPeriodDto,
  CostCenterAllocationRunsQueryDto,
  CostCenterAssignmentDto,
  CostCenterAssignmentTargetsQueryDto,
  CostCenterBookingsQueryDto,
  CostCenterBudgetDto,
  CostCenterFieldsDto,
  CostCenterListQueryDto,
  CostCenterRangeQueryDto,
  CostCenterReallocationDto,
  CostCenterRebuildDto,
  CostCenterStatisticsQueryDto,
  CostCenterViewQueryDto,
  CostCenterWriteDto,
} from '../dto/cost-center.dto';
import { CostCenterAllocationService } from '../services/cost-center-allocation.service';
import { CostCenterLedgerService } from '../services/cost-center-ledger.service';
import { publishCostCenterEvent } from '../services/cost-center-notifier';
import { CostCentersAdminService } from '../services/cost-centers-admin.service';
import { resolveCostCenterReadScope, resolveCostCenterWriteTenant } from '../utils/cost-center-scope.util';

/**
 * Cost accounting (internal controlling): cost centers, default assignments, budgets, the cost center journal,
 * reallocations, allocation keys and statistics. Tenant-scoped by default; `viewTenantId` (another tenant, or `all`
 * for read-only aggregation) needs TENANTS_ALLOW_GLOBAL_VIEWS.
 */
@Controller('admin/billing/cost-centers')
@UsersRoles(UserRole.ADMIN, UserRole.MANAGER)
export class AdminCostCentersController {
  constructor(
    private readonly globalViews: TenantsGlobalViewsConfigService,
    private readonly admin: CostCentersAdminService,
    private readonly allocations: CostCenterAllocationService,
    private readonly ledger: CostCenterLedgerService,
    private readonly spoolDownloads: SpoolDownloadService,
    @Optional() private readonly notifications?: BillingNotificationPublisher,
  ) {}

  // ── Reads ────────────────────────────────────────────────────────────────

  @Get()
  @RequireScopes('cost_centers:admin')
  async list(@Query() q: CostCenterListQueryDto) {
    return await this.admin.list(this.read(q.viewTenantId), q);
  }

  @Get('summary')
  @RequireScopes('cost_centers:admin')
  async summary(@Query() q: CostCenterRangeQueryDto) {
    return await this.admin.summary(this.read(q.viewTenantId), q.from, q.to);
  }

  @Get('statistics')
  @RequireScopes('cost_centers:admin')
  async statistics(@Query() q: CostCenterStatisticsQueryDto, @Req() req: RequestWithUser) {
    // Calculated internal labour (employee cost rates) only for admins.
    return await this.admin.statistics(
      this.read(q.viewTenantId),
      q.from,
      q.to,
      q.costCenterId,
      canSeeInternalCosts(getUserFromRequest(req)),
    );
  }

  @Get('bookings')
  @RequireScopes('cost_centers:admin')
  async bookings(@Query() q: CostCenterBookingsQueryDto) {
    return await this.admin.listBookings(this.read(q.viewTenantId), q);
  }

  @Get('bookings/export')
  @RequireScopes('cost_centers:admin')
  async exportBookings(@Query() q: CostCenterBookingsQueryDto): Promise<StreamableFile> {
    const csv = await this.admin.exportBookingsCsv(this.read(q.viewTenantId), q);

    return new StreamableFile(Buffer.from(csv, 'utf8'), {
      type: 'text/csv; charset=utf-8',
      disposition: attachmentDisposition(`cost-center-journal-${q.from ?? 'all'}-${q.to ?? 'all'}.csv`),
    });
  }

  /** Spools the journal CSV (console); archived under export/cost-centers in the file explorer. */
  @Post('bookings/export/spool')
  @HttpCode(202)
  @RequireScopes('cost_centers:admin', 'spooler:admin')
  async spoolExportBookings(
    @Body() dto: CostCenterBookingsQueryDto,
    @Req() req: RequestWithUser,
  ): Promise<SpoolJobResponseDto> {
    return mapSpoolJob(await this.spoolDownloads.costCenterJournal(dto, getUserFromRequest(req).userId ?? undefined));
  }

  @Get('assignment-targets/coverage')
  @RequireScopes('cost_centers:admin')
  async assignmentCoverage(@Query() q: CostCenterViewQueryDto) {
    return await this.admin.assignmentCoverage(resolveCostCenterWriteTenant(this.globalViews, q.viewTenantId));
  }

  @Get('assignment-targets')
  @RequireScopes('cost_centers:admin')
  async assignmentTargets(@Query() q: CostCenterAssignmentTargetsQueryDto) {
    // Master data of one tenant (no aggregate): the switch's tenant or the request tenant.
    return await this.admin.listTargets(resolveCostCenterWriteTenant(this.globalViews, q.viewTenantId), q);
  }

  @Get('allocation-keys')
  @RequireScopes('cost_centers:admin')
  async listKeys(@Query() q: CostCenterViewQueryDto) {
    return await this.allocations.listKeys(this.read(q.viewTenantId));
  }

  @Get('allocation-runs')
  @RequireScopes('cost_centers:admin')
  async listRuns(@Query() q: CostCenterAllocationRunsQueryDto) {
    return await this.allocations.listRuns(this.read(q.viewTenantId), q);
  }

  @Get(':id')
  @RequireScopes('cost_centers:admin')
  async get(@Param('id', new ParseUUIDPipe({ version: '4' })) id: string, @Query() q: CostCenterViewQueryDto) {
    return await this.admin.get(this.read(q.viewTenantId), id);
  }

  // ── Master data ──────────────────────────────────────────────────────────

  @Post()
  @RequireScopes('cost_centers:admin')
  async create(@Body() dto: CostCenterFieldsDto) {
    const tenantId = this.write(dto.viewTenantId);
    const created = await this.admin.create(tenantId, dto);

    this.emit(tenantId, 'cost_center.created', { costCenter: created });

    return created;
  }

  @Post('assignments')
  @HttpCode(200)
  @RequireScopes('cost_centers:admin')
  async assign(@Body() dto: CostCenterAssignmentDto) {
    const tenantId = this.write(dto.viewTenantId);
    const result = await this.admin.setAssignment(tenantId, dto);

    this.emit(tenantId, 'cost_center.assignment.updated', result);

    return result;
  }

  @Post('reallocations')
  @RequireScopes('cost_centers:admin')
  async reallocate(@Body() dto: CostCenterReallocationDto, @Req() req: RequestWithUser) {
    const tenantId = this.write(dto.viewTenantId);
    const result = await this.admin.reallocate(tenantId, dto, getUserFromRequest(req).userId ?? null);

    this.emit(tenantId, 'cost_center.reallocation.booked', {
      groupId: result.groupId,
      date: dto.date,
      fromCostCenterId: dto.fromCostCenterId,
      toCostCenterId: dto.toCostCenterId,
      direction: dto.direction,
      amount: dto.amount,
      currency: result.currency,
      description: dto.description,
    });

    return result;
  }

  @Post('reallocations/:groupId/reverse')
  @HttpCode(200)
  @RequireScopes('cost_centers:admin')
  async reverseReallocation(
    @Param('groupId', new ParseUUIDPipe({ version: '4' })) groupId: string,
    @Body() dto: CostCenterWriteDto,
    @Req() req: RequestWithUser,
  ) {
    const tenantId = this.write(dto.viewTenantId);
    const result = await this.admin.reverseReallocation(tenantId, groupId, getUserFromRequest(req).userId ?? null);

    this.emit(tenantId, 'cost_center.reallocation.reversed', { groupId, reversalGroupId: result.groupId });

    return result;
  }

  /** Books documents not yet in the cost center ledger (normally done by the background job). */
  @Post('sync')
  @HttpCode(200)
  @RequireScopes('cost_centers:admin')
  async sync(@Body() dto: CostCenterWriteDto) {
    return { result: await this.ledger.catchUp(this.write(dto.viewTenantId)) };
  }

  /** Re-resolves the automatic bookings of a period with the current defaults. */
  @Post('rebuild')
  @HttpCode(200)
  @RequireScopes('cost_centers:admin')
  async rebuild(@Body() dto: CostCenterRebuildDto) {
    return await this.ledger.rebuild(this.write(dto.viewTenantId), dto.from, dto.to);
  }

  @Post('allocation-keys')
  @RequireScopes('cost_centers:admin')
  async createKey(@Body() dto: CostCenterAllocationKeyDto) {
    const tenantId = this.write(dto.viewTenantId);
    const result = await this.allocations.createKey(tenantId, dto);

    this.emit(tenantId, 'cost_center.allocation_key.created', { id: result.id, ...keyPayload(dto) });

    return result;
  }

  @Post('allocation-keys/:id')
  @HttpCode(200)
  @RequireScopes('cost_centers:admin')
  async updateKey(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() dto: CostCenterAllocationKeyDto,
  ) {
    const tenantId = this.write(dto.viewTenantId);
    const result = await this.allocations.updateKey(tenantId, id, dto);

    this.emit(tenantId, 'cost_center.allocation_key.updated', { id, ...keyPayload(dto) });

    return result;
  }

  @Delete('allocation-keys/:id')
  @HttpCode(204)
  @RequireScopes('cost_centers:admin')
  async deleteKey(@Param('id', new ParseUUIDPipe({ version: '4' })) id: string, @Query() q: CostCenterViewQueryDto) {
    const tenantId = this.write(q.viewTenantId);

    await this.allocations.deleteKey(tenantId, id);
    this.emit(tenantId, 'cost_center.allocation_key.deleted', { id });
  }

  @Post('allocation-keys/:id/preview')
  @HttpCode(200)
  @RequireScopes('cost_centers:admin')
  async preview(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() dto: CostCenterAllocationPeriodDto,
  ) {
    return await this.allocations.preview(this.write(dto.viewTenantId), id, dto.period);
  }

  @Post('allocation-keys/:id/run')
  @RequireScopes('cost_centers:admin')
  async runKey(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() dto: CostCenterAllocationPeriodDto,
    @Req() req: RequestWithUser,
  ) {
    const tenantId = this.write(dto.viewTenantId);
    const result = await this.allocations.run(
      tenantId,
      id,
      dto.period,
      CostCenterAllocationTrigger.MANUAL,
      getUserFromRequest(req).userId ?? null,
    );

    if (result) {
      this.emit(tenantId, 'cost_center.allocation.booked', {
        runId: result.runId,
        keyId: id,
        period: dto.period,
        baseAmount: result.baseAmount,
        currency: result.currency,
        trigger: CostCenterAllocationTrigger.MANUAL,
      });
    }

    return result;
  }

  @Post('allocation-runs/:id/reverse')
  @HttpCode(204)
  @RequireScopes('cost_centers:admin')
  async reverseRun(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() dto: CostCenterWriteDto,
    @Req() req: RequestWithUser,
  ) {
    const tenantId = this.write(dto.viewTenantId);

    await this.allocations.reverseRun(tenantId, id, getUserFromRequest(req).userId ?? null);
    this.emit(tenantId, 'cost_center.allocation.reversed', { runId: id });
  }

  @Post(':id')
  @HttpCode(200)
  @RequireScopes('cost_centers:admin')
  async update(@Param('id', new ParseUUIDPipe({ version: '4' })) id: string, @Body() dto: CostCenterFieldsDto) {
    const tenantId = this.write(dto.viewTenantId);
    const updated = await this.admin.update(tenantId, id, dto);

    this.emit(tenantId, 'cost_center.updated', { costCenter: updated });

    return updated;
  }

  @Delete(':id')
  @HttpCode(204)
  @RequireScopes('cost_centers:admin')
  async delete(@Param('id', new ParseUUIDPipe({ version: '4' })) id: string, @Query() q: CostCenterViewQueryDto) {
    const tenantId = this.write(q.viewTenantId);

    await this.admin.delete(tenantId, id);
    this.emit(tenantId, 'cost_center.deleted', { id });
  }

  @Put(':id/budgets/:year')
  @RequireScopes('cost_centers:admin')
  async upsertBudget(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Param('year', ParseIntPipe) year: number,
    @Body() dto: CostCenterBudgetDto,
  ) {
    const tenantId = this.write(dto.viewTenantId);
    const result = await this.admin.upsertBudget(tenantId, id, year, dto);

    this.emit(tenantId, 'cost_center.budget.saved', {
      costCenterId: id,
      year,
      incomeBudget: dto.incomeBudget,
      expenseBudget: dto.expenseBudget,
    });

    return result;
  }

  @Delete(':id/budgets/:year')
  @HttpCode(204)
  @RequireScopes('cost_centers:admin')
  async deleteBudget(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Param('year', ParseIntPipe) year: number,
    @Query() q: CostCenterViewQueryDto,
  ) {
    const tenantId = this.write(q.viewTenantId);

    await this.admin.deleteBudget(tenantId, id, year);
    this.emit(tenantId, 'cost_center.budget.deleted', { costCenterId: id, year });
  }

  private emit(tenantId: string, type: BillingNotificationEventType, data: object): void {
    publishCostCenterEvent(this.notifications, tenantId, type, data as Record<string, unknown>);
  }

  private read(viewTenantId?: string) {
    return resolveCostCenterReadScope(this.globalViews, viewTenantId);
  }

  private write(viewTenantId?: string) {
    return resolveCostCenterWriteTenant(this.globalViews, viewTenantId);
  }
}

function keyPayload(dto: CostCenterAllocationKeyDto) {
  return {
    name: dto.name,
    sourceCostCenterId: dto.sourceCostCenterId,
    shares: dto.shares.map((share) => ({ costCenterId: share.costCenterId, percent: share.percent })),
    active: dto.active ?? true,
  };
}
