import { getUserFromRequest, type RequestWithUser } from '@forepath/decabill/backend/util-billing-access';
import { RequireScopes, UserRole, UsersRoles } from '@forepath/identity/backend';
import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  StreamableFile,
  UseGuards,
  HttpCode,
} from '@nestjs/common';

import { BillingAuditLogService } from '../../services/billing-audit-log.service';
import { TenantsGlobalViewsConfigService } from '../../services/tenants-global-views-config.service';
import { SpoolDownloadService } from '../../spooler/spool-download.service';
import { mapSpoolJob, type SpoolJobResponseDto } from '../../spooler/spooler.dto';
import { ComputeVatReturnDto, PayVatReturnDto, SubmitVatReturnDto } from '../dto/accounting.dto';
import { AccountingEnabledGuard } from '../guards/accounting-enabled.guard';
import { AccountingVatReturnService } from '../services/accounting-vat-return.service';
import { assertGlobalAccounting } from '../utils/accounting-scope.util';

/** VAT returns of the active country profile (computed for manual filing). Entity-wide: global views only. */
@Controller('admin/billing/accounting/vat-returns')
@UsersRoles(UserRole.ADMIN, UserRole.MANAGER)
@UseGuards(AccountingEnabledGuard)
export class AdminAccountingVatController {
  constructor(
    private readonly globalViews: TenantsGlobalViewsConfigService,
    private readonly vatReturns: AccountingVatReturnService,
    private readonly auditLog: BillingAuditLogService,
    private readonly spoolDownloads: SpoolDownloadService,
  ) {}

  @Get('definitions')
  @RequireScopes('accounting_audit:admin')
  definitions() {
    assertGlobalAccounting(this.globalViews);

    return this.vatReturns.definitions();
  }

  @Get()
  @RequireScopes('accounting_audit:admin')
  async list(
    @Query('definitionKey') definitionKey?: string,
    @Query('limit', new ParseIntPipe({ optional: true })) limit = 50,
    @Query('offset', new ParseIntPipe({ optional: true })) offset = 0,
  ) {
    assertGlobalAccounting(this.globalViews);

    return await this.vatReturns.list(definitionKey, Math.min(limit, 200), offset);
  }

  @Get('statistics')
  @RequireScopes('accounting_audit:admin')
  async statistics() {
    assertGlobalAccounting(this.globalViews);

    const { items } = await this.vatReturns.list(undefined, 200, 0);
    // Figures are in the VAT currency; the total only adds returns in the current one (a country change keeps older
    // returns in their own currency, see `series[].currency`).
    const currency = this.vatReturns.vatCurrency();
    const periodic = items
      .filter((r) => r.resultAmount != null)
      .sort((a, b) => a.periodStart.localeCompare(b.periodStart));

    return {
      currency,
      kpis: {
        returns: items.length,
        drafts: items.filter((r) => r.status === 'draft').length,
        submitted: items.filter((r) => r.status === 'submitted').length,
        paid: items.filter((r) => r.status === 'paid').length,
        payableTotal: periodic
          .filter((r) => (r.currency ?? currency) === currency)
          .reduce((s, r) => s + Math.max(0, Number(r.resultAmount)), 0),
      },
      series: periodic.map((r) => ({
        key: r.definitionKey,
        period: r.periodStart,
        result: Number(r.resultAmount),
        status: r.status,
        currency: r.currency ?? currency,
      })),
    };
  }

  @Get(':id')
  @RequireScopes('accounting_audit:admin')
  async get(@Param('id', new ParseUUIDPipe({ version: '4' })) id: string) {
    assertGlobalAccounting(this.globalViews);

    return await this.vatReturns.get(id);
  }

  /** Spools the VAT return CSV (console); archived under export/accounting in the file explorer. */
  @Post(':id/csv/spool')
  @RequireScopes('accounting_audit:admin', 'spooler:admin')
  @HttpCode(202)
  async spoolCsv(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Req() req: RequestWithUser,
  ): Promise<SpoolJobResponseDto> {
    return mapSpoolJob(await this.spoolDownloads.vatReturn(id, getUserFromRequest(req).userId ?? undefined));
  }

  @Get(':id/csv')
  @RequireScopes('accounting_audit:admin')
  async csv(@Param('id', new ParseUUIDPipe({ version: '4' })) id: string): Promise<StreamableFile> {
    assertGlobalAccounting(this.globalViews);

    const file = await this.vatReturns.csvFile(id);

    return new StreamableFile(file.content, {
      type: file.contentType,
      disposition: `attachment; filename="${file.fileName}"`,
    });
  }

  @Post('compute')
  @RequireScopes('accounting:admin')
  async compute(@Body() dto: ComputeVatReturnDto, @Req() req: RequestWithUser) {
    assertGlobalAccounting(this.globalViews);

    const row = await this.vatReturns.compute(dto);

    await this.auditLog.log({
      process: 'accounting.vat_return.compute',
      level: 'info',
      message: `VAT return ${dto.definitionKey} ${dto.periodStart} – ${dto.periodEnd} computed`,
      userId: getUserFromRequest(req).userId ?? undefined,
      context: { vatReturnId: row.id, result: row.resultAmount },
    });

    return row;
  }

  @Post(':id/submit')
  @RequireScopes('accounting:admin')
  async submit(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() dto: SubmitVatReturnDto,
    @Req() req: RequestWithUser,
  ) {
    assertGlobalAccounting(this.globalViews);

    const userId = getUserFromRequest(req).userId ?? null;
    const row = await this.vatReturns.submit(id, dto, userId);

    await this.auditLog.log({
      process: 'accounting.vat_return.submit',
      level: 'info',
      message: `VAT return ${row.definitionKey} ${row.periodStart} – ${row.periodEnd} submitted; periods locked`,
      userId: userId ?? undefined,
      context: { vatReturnId: id, filingReference: dto.filingReference },
    });

    return row;
  }

  @Post(':id/payment')
  @RequireScopes('accounting:admin')
  async pay(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() dto: PayVatReturnDto,
    @Req() req: RequestWithUser,
  ) {
    assertGlobalAccounting(this.globalViews);

    const userId = getUserFromRequest(req).userId ?? null;
    const row = await this.vatReturns.recordPayment(id, dto, userId);

    await this.auditLog.log({
      process: 'accounting.vat_return.payment',
      level: 'info',
      message: `VAT return ${row.definitionKey} payment booked`,
      userId: userId ?? undefined,
      context: { vatReturnId: id, amount: dto.amount, date: dto.date },
    });

    return row;
  }
}
