import { getUserFromRequest, type RequestWithUser } from '@forepath/decabill/backend/util-billing-access';
import { RequireScopes, UserRole, UsersRoles } from '@forepath/identity/backend';
import { getTenantIdOrDefault } from '@forepath/shared/backend';
import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Optional,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  Res,
  StreamableFile,
} from '@nestjs/common';
import type { Response } from 'express';

import { AccountingConfigService } from '../accounting/services/accounting-config.service';
import { MarkInvoicePaymentStatusDto, RecordInvoiceSettlementDto, VoidInvoiceDto } from '../dto/admin-billing.dto';
import {
  AdminBillNowDto,
  type AdminBillNowResponseDto,
  type AdminBillingSummaryResponseDto,
  type AdminSubscriptionListItemDto,
  type BillingStatisticsByCountryDto,
  type BillingStatisticsByProductDto,
  type BillingStatisticsSummaryDto,
  type PaginatedAdminInvoicesResponseDto,
  type PaginatedAdminSubscriptionsResponseDto,
  type PaginatedBillingAuditLogsResponseDto,
} from '../dto/admin-billing.dto';
import type { AdminInvoiceListItemDto, InvoiceSettlementResponseDto } from '../dto/admin-billing.dto';
import type { BillingCapabilitiesResponseDto } from '../dto/admin-datev-export.dto';
import { CancelSubscriptionDto } from '../dto/cancel-subscription.dto';
import { MarkDocumentSentDto } from '../dto/document-delivery.dto';
import { type EffectiveDocumentTermsResponseDto, mapEffectiveDocumentTermsToResponse } from '../dto/document-terms.dto';
import { InstantCancelSubscriptionDto } from '../dto/instant-cancel-subscription.dto';
import {
  CreateManualInvoiceDto,
  IssueManualInvoiceDto,
  UpdateManualInvoiceDto,
  type ManualInvoiceDetailResponseDto,
} from '../dto/manual-invoice.dto';
import { ResumeSubscriptionDto } from '../dto/resume-subscription.dto';
import { SubscriptionResponseDto } from '../dto/subscription-response.dto';
import { TaxPreviewRequestDto } from '../dto/tax-preview.dto';
import { WithdrawSubscriptionDto } from '../dto/withdraw-subscription.dto';
import { DunningStatisticsService, type DunningStatisticsDto } from '../dunning/services/dunning-statistics.service';
import { PostalLetterService } from '../postal-providers/postal-letter.service';
import { InvoicesRepository } from '../repositories/invoices.repository';
import { AdminBillNowService } from '../services/admin-bill-now.service';
import { BillingAdminService } from '../services/billing-admin.service';
import { BillingAuditLogService } from '../services/billing-audit-log.service';
import { BillingDocumentTermsConfigService } from '../services/billing-document-terms-config.service';
import { BillingStatisticsQueryService } from '../services/billing-statistics-query.service';
import { BillingTenantService } from '../services/billing-tenant.service';
import { DatevExportConfigService } from '../services/datev-export-config.service';
import { EInvoiceFormatConfigService } from '../services/e-invoice-format-config.service';
import { InvoiceAdminService } from '../services/invoice-admin.service';
import { InvoiceService } from '../services/invoice.service';
import { ManualInvoiceService } from '../services/manual-invoice.service';
import { StoredFileSigningConfigService } from '../services/stored-file-signing-config.service';
import { TaxPreviewService } from '../services/tax-preview.service';
import { TenantsGlobalViewsConfigService } from '../services/tenants-global-views-config.service';
import { DecideArticleOrderDto } from '../shop/dto/shop.dto';
import { InvoiceDocumentSpoolDto } from '../spooler/spool-download.dto';
import { SpoolDownloadService } from '../spooler/spool-download.service';
import { mapSpoolJob, type SpoolJobResponseDto } from '../spooler/spooler.dto';

@Controller('admin/billing')
@UsersRoles(UserRole.ADMIN, UserRole.MANAGER)
export class AdminBillingController {
  constructor(
    private readonly billingAdminService: BillingAdminService,
    private readonly adminBillNowService: AdminBillNowService,
    private readonly invoiceAdminService: InvoiceAdminService,
    private readonly manualInvoiceService: ManualInvoiceService,
    private readonly statisticsQueryService: BillingStatisticsQueryService,
    private readonly dunningStatistics: DunningStatisticsService,
    private readonly auditLogService: BillingAuditLogService,
    private readonly invoiceService: InvoiceService,
    private readonly invoicesRepository: InvoicesRepository,
    private readonly datevExportConfigService: DatevExportConfigService,
    private readonly tenantsGlobalViewsConfig: TenantsGlobalViewsConfigService,
    private readonly billingTenantService: BillingTenantService,
    private readonly taxPreviewService: TaxPreviewService,
    private readonly storedFileSigningConfig: StoredFileSigningConfigService,
    private readonly documentTermsConfig: BillingDocumentTermsConfigService,
    private readonly accountingConfig: AccountingConfigService,
    private readonly einvoiceFormats: EInvoiceFormatConfigService,
    private readonly spoolDownloads: SpoolDownloadService,
    @Optional() private readonly postalLetterService?: PostalLetterService,
  ) {}

  @RequireScopes('billing:admin')
  @Post('tax/preview')
  async previewTax(@Body() dto: TaxPreviewRequestDto) {
    return await this.taxPreviewService.preview(dto);
  }

  /** Global default payment / delivery terms (`BILLING_DEFAULT_*`), shown as the inherited value in admin forms. */
  @RequireScopes('billing:admin')
  @Get('document-terms/defaults')
  getDocumentTermsDefaults(): EffectiveDocumentTermsResponseDto {
    return mapEffectiveDocumentTermsToResponse(this.documentTermsConfig.getDefaults());
  }

  @RequireScopes('billing:admin')
  @Get('capabilities')
  getCapabilities(): BillingCapabilitiesResponseDto {
    const tenantId = getTenantIdOrDefault();
    const globalViewsAllowed = this.tenantsGlobalViewsConfig.isGlobalViewsAllowedForTenant(tenantId);

    return {
      datevExportEnabled: this.datevExportConfigService.isEnabled(),
      unifiedExportAllowed: this.datevExportConfigService.isUnifiedExportAllowedForTenant(tenantId),
      globalViewsAllowed,
      viewableTenants: globalViewsAllowed ? [...this.billingTenantService.getConfiguredTenants()] : [tenantId],
      fileSigningEnabled: Boolean(this.storedFileSigningConfig.getSecret()),
      accountingEnabled: this.accountingConfig.isEnabled(),
      accountingGlobalAccess: this.accountingConfig.isEnabled() && globalViewsAllowed,
      accountingCountry: this.accountingConfig.isEnabled() ? this.accountingConfig.getConfig().country : null,
      accountingMissingPrerequisites: this.accountingConfig.isEnabled()
        ? []
        : this.accountingConfig.getMissingCorePrerequisites(),
      einvoiceFormats: this.einvoiceFormats.list().map((f) => ({ format: f.format, label: f.label })),
      einvoiceDefaultFormat: this.einvoiceFormats.getDefault(),
      postalDelivery: this.postalLetterService?.getAvailability() ?? {
        available: false,
        provider: null,
        providerName: null,
      },
    };
  }

  @RequireScopes('billing:admin')
  @Get('summary')
  async getSummary(): Promise<AdminBillingSummaryResponseDto> {
    return await this.billingAdminService.getGlobalSummary();
  }

  @RequireScopes('billing:admin')
  @Post('bill-now')
  async billNow(@Body() dto: AdminBillNowDto, @Req() req?: RequestWithUser): Promise<AdminBillNowResponseDto> {
    const userInfo = getUserFromRequest(req || ({} as RequestWithUser));

    if (!userInfo.userId) {
      throw new BadRequestException('User not authenticated');
    }

    return await this.adminBillNowService.queueBillNow(userInfo.userId, dto);
  }

  @RequireScopes('subscriptions:admin')
  @Get('users/:userId/subscriptions')
  async listUserSubscriptions(
    @Param('userId', new ParseUUIDPipe({ version: '4' })) userId: string,
    @Query('limit', new ParseIntPipe({ optional: true })) limit?: number,
    @Query('offset', new ParseIntPipe({ optional: true })) offset?: number,
  ): Promise<SubscriptionResponseDto[]> {
    return await this.billingAdminService.listUserSubscriptions(userId, limit ?? 100, offset ?? 0);
  }

  @RequireScopes('subscriptions:admin')
  @Get('subscriptions')
  async listSubscriptions(
    @Query('limit', new ParseIntPipe({ optional: true })) limit?: number,
    @Query('offset', new ParseIntPipe({ optional: true })) offset?: number,
    @Query('search') search?: string,
    @Query('userId') userId?: string,
  ): Promise<PaginatedAdminSubscriptionsResponseDto> {
    return await this.billingAdminService.listSubscriptionsForAdmin({
      limit: limit ?? 10,
      offset: offset ?? 0,
      search,
      userId,
    });
  }

  @RequireScopes('subscriptions:admin')
  @Post('subscriptions/:id/cancel')
  async cancelSubscription(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() _dto: CancelSubscriptionDto,
  ): Promise<AdminSubscriptionListItemDto> {
    return await this.billingAdminService.cancelSubscriptionForAdmin(id);
  }

  @RequireScopes('subscriptions:admin')
  @Post('subscriptions/:id/withdraw')
  async withdrawSubscription(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() _dto: WithdrawSubscriptionDto,
  ): Promise<AdminSubscriptionListItemDto> {
    return await this.billingAdminService.withdrawSubscriptionForAdmin(id);
  }

  @RequireScopes('subscriptions:admin')
  @Post('subscriptions/:id/instant-cancel')
  async instantCancelSubscription(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() _dto: InstantCancelSubscriptionDto,
  ): Promise<AdminSubscriptionListItemDto> {
    return await this.billingAdminService.instantCancelSubscriptionForAdmin(id);
  }

  /** Plan order with confirmation handling: start the subscription. */
  @RequireScopes('subscriptions:admin')
  @Post('subscriptions/:id/confirm')
  async confirmSubscription(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Req() req?: RequestWithUser,
  ): Promise<AdminSubscriptionListItemDto> {
    return await this.billingAdminService.confirmSubscriptionForAdmin(
      id,
      getUserFromRequest(req || ({} as RequestWithUser)).userId,
    );
  }

  /** Plan order with confirmation handling: decline it (nothing was provisioned or billed). */
  @RequireScopes('subscriptions:admin')
  @Post('subscriptions/:id/decline')
  async declineSubscription(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() dto: DecideArticleOrderDto,
    @Req() req?: RequestWithUser,
  ): Promise<AdminSubscriptionListItemDto> {
    return await this.billingAdminService.declineSubscriptionForAdmin(
      id,
      getUserFromRequest(req || ({} as RequestWithUser)).userId,
      dto.note,
    );
  }

  @RequireScopes('subscriptions:admin')
  @Post('subscriptions/:id/resume')
  async resumeSubscription(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() _dto: ResumeSubscriptionDto,
  ): Promise<AdminSubscriptionListItemDto> {
    return await this.billingAdminService.resumeSubscriptionForAdmin(id);
  }

  @RequireScopes('invoices:admin')
  @Get('invoices')
  async listInvoices(
    @Query('limit', new ParseIntPipe({ optional: true })) limit?: number,
    @Query('offset', new ParseIntPipe({ optional: true })) offset?: number,
    @Query('search') search?: string,
    @Query('userId') userId?: string,
  ): Promise<PaginatedAdminInvoicesResponseDto> {
    return await this.invoiceAdminService.listInvoices({
      limit: limit ?? 10,
      offset: offset ?? 0,
      search,
      userId,
    });
  }

  /** @deprecated Use GET /admin/billing/invoices */
  @RequireScopes('invoices:admin')
  @Get('invoices/open-overdue')
  async listOpenOverdue(
    @Query('limit', new ParseIntPipe({ optional: true })) limit?: number,
    @Query('offset', new ParseIntPipe({ optional: true })) offset?: number,
    @Query('search') search?: string,
    @Query('userId') userId?: string,
  ): Promise<PaginatedAdminInvoicesResponseDto> {
    return await this.listInvoices(limit, offset, search, userId);
  }

  @RequireScopes('invoices:admin')
  @Post('invoices/manual')
  async createManualInvoice(
    @Body() dto: CreateManualInvoiceDto,
    @Req() req?: RequestWithUser,
  ): Promise<ManualInvoiceDetailResponseDto> {
    const userInfo = getUserFromRequest(req || ({} as RequestWithUser));

    if (!userInfo.userId) {
      throw new BadRequestException('User not authenticated');
    }

    return await this.manualInvoiceService.createDraft(dto, userInfo.userId);
  }

  @RequireScopes('invoices:admin')
  @Get('invoices/:invoiceRefId')
  async getInvoiceDetail(
    @Param('invoiceRefId', new ParseUUIDPipe({ version: '4' })) invoiceRefId: string,
  ): Promise<ManualInvoiceDetailResponseDto> {
    return await this.manualInvoiceService.getDetail(invoiceRefId);
  }

  @RequireScopes('invoices:admin')
  @Post('invoices/:invoiceRefId/issue')
  async issueManualInvoice(
    @Param('invoiceRefId', new ParseUUIDPipe({ version: '4' })) invoiceRefId: string,
    @Body() dto: IssueManualInvoiceDto,
    @Req() req?: RequestWithUser,
  ): Promise<ManualInvoiceDetailResponseDto> {
    const userInfo = getUserFromRequest(req || ({} as RequestWithUser));

    if (!userInfo.userId) {
      throw new BadRequestException('User not authenticated');
    }

    return await this.manualInvoiceService.issueDraft(invoiceRefId, userInfo.userId, dto);
  }

  @RequireScopes('invoices:admin')
  @Post('invoices/:invoiceRefId')
  async updateManualInvoice(
    @Param('invoiceRefId', new ParseUUIDPipe({ version: '4' })) invoiceRefId: string,
    @Body() dto: UpdateManualInvoiceDto,
    @Req() req?: RequestWithUser,
  ): Promise<ManualInvoiceDetailResponseDto> {
    const userInfo = getUserFromRequest(req || ({} as RequestWithUser));

    if (!userInfo.userId) {
      throw new BadRequestException('User not authenticated');
    }

    return await this.manualInvoiceService.updateDraft(invoiceRefId, dto, userInfo.userId);
  }

  @RequireScopes('invoices:admin')
  @Delete('invoices/:invoiceRefId')
  @HttpCode(HttpStatus.NO_CONTENT)
  async deleteManualInvoice(
    @Param('invoiceRefId', new ParseUUIDPipe({ version: '4' })) invoiceRefId: string,
    @Req() req?: RequestWithUser,
  ): Promise<void> {
    const userInfo = getUserFromRequest(req || ({} as RequestWithUser));

    if (!userInfo.userId) {
      throw new BadRequestException('User not authenticated');
    }

    await this.manualInvoiceService.deleteDraft(invoiceRefId, userInfo.userId);
  }

  @RequireScopes('invoices:admin')
  @Post('invoices/:invoiceRefId/void')
  async voidInvoice(
    @Param('invoiceRefId', new ParseUUIDPipe({ version: '4' })) invoiceRefId: string,
    @Body() dto: VoidInvoiceDto,
    @Req() req?: RequestWithUser,
  ): Promise<AdminInvoiceListItemDto> {
    const userInfo = getUserFromRequest(req || ({} as RequestWithUser));

    if (!userInfo.userId) {
      throw new BadRequestException('User not authenticated');
    }

    return await this.invoiceAdminService.voidInvoice(invoiceRefId, userInfo.userId, dto);
  }

  /** Emails an invoice that was issued without notification (spooled; the response carries the spool job id). */
  @RequireScopes('invoices:admin')
  @Post('invoices/:invoiceRefId/send')
  async sendInvoice(
    @Param('invoiceRefId', new ParseUUIDPipe({ version: '4' })) invoiceRefId: string,
    @Req() req?: RequestWithUser,
  ): Promise<AdminInvoiceListItemDto> {
    const userInfo = getUserFromRequest(req || ({} as RequestWithUser));

    if (!userInfo.userId) {
      throw new BadRequestException('User not authenticated');
    }

    return await this.invoiceAdminService.sendInvoice(invoiceRefId, userInfo.userId);
  }

  /** Emails the credit note of an invoice that was voided without notification (spooled). */
  @RequireScopes('invoices:admin')
  @Post('invoices/:invoiceRefId/send-credit-note')
  async sendCreditNote(
    @Param('invoiceRefId', new ParseUUIDPipe({ version: '4' })) invoiceRefId: string,
    @Req() req?: RequestWithUser,
  ): Promise<AdminInvoiceListItemDto> {
    const userInfo = getUserFromRequest(req || ({} as RequestWithUser));

    if (!userInfo.userId) {
      throw new BadRequestException('User not authenticated');
    }

    return await this.invoiceAdminService.sendCreditNote(invoiceRefId, userInfo.userId);
  }

  /**
   * Sends an invoice issued without notification as a physical letter through the tenant's postal provider (spooled).
   * Letters cost money, so tokens additionally need `letters:admin`.
   */
  @RequireScopes('invoices:admin', 'letters:admin')
  @Post('invoices/:invoiceRefId/send-letter')
  async sendInvoiceLetter(
    @Param('invoiceRefId', new ParseUUIDPipe({ version: '4' })) invoiceRefId: string,
    @Req() req?: RequestWithUser,
  ): Promise<AdminInvoiceListItemDto> {
    return await this.invoiceAdminService.sendInvoiceLetter(invoiceRefId, this.requireAdminUserId(req));
  }

  /** Sends the credit note of an invoice voided without notification as a physical letter (spooled). */
  @RequireScopes('invoices:admin', 'letters:admin')
  @Post('invoices/:invoiceRefId/send-credit-note-letter')
  async sendCreditNoteLetter(
    @Param('invoiceRefId', new ParseUUIDPipe({ version: '4' })) invoiceRefId: string,
    @Req() req?: RequestWithUser,
  ): Promise<AdminInvoiceListItemDto> {
    return await this.invoiceAdminService.sendCreditNoteLetter(invoiceRefId, this.requireAdminUserId(req));
  }

  /** Records that an invoice issued without notification was sent outside Decabill (nothing is sent). */
  @RequireScopes('invoices:admin')
  @Post('invoices/:invoiceRefId/mark-sent')
  async markInvoiceSent(
    @Param('invoiceRefId', new ParseUUIDPipe({ version: '4' })) invoiceRefId: string,
    @Body() dto: MarkDocumentSentDto,
    @Req() req?: RequestWithUser,
  ): Promise<AdminInvoiceListItemDto> {
    return await this.invoiceAdminService.markInvoiceSent(invoiceRefId, this.requireAdminUserId(req), dto);
  }

  /** Records that the credit note of a voided invoice was sent outside Decabill (nothing is sent). */
  @RequireScopes('invoices:admin')
  @Post('invoices/:invoiceRefId/mark-credit-note-sent')
  async markCreditNoteSent(
    @Param('invoiceRefId', new ParseUUIDPipe({ version: '4' })) invoiceRefId: string,
    @Body() dto: MarkDocumentSentDto,
    @Req() req?: RequestWithUser,
  ): Promise<AdminInvoiceListItemDto> {
    return await this.invoiceAdminService.markCreditNoteSent(invoiceRefId, this.requireAdminUserId(req), dto);
  }

  @RequireScopes('invoices:admin')
  @Post('invoices/:invoiceRefId/mark-paid')
  async markPaid(
    @Param('invoiceRefId', new ParseUUIDPipe({ version: '4' })) invoiceRefId: string,
    @Body() dto: MarkInvoicePaymentStatusDto,
    @Req() req?: RequestWithUser,
  ): Promise<AdminInvoiceListItemDto> {
    const userInfo = getUserFromRequest(req || ({} as RequestWithUser));

    if (!userInfo.userId) {
      throw new BadRequestException('User not authenticated');
    }

    return await this.invoiceAdminService.markPaidManual(invoiceRefId, userInfo.userId, dto);
  }

  @RequireScopes('invoices:admin')
  @Post('invoices/:invoiceRefId/mark-unpaid')
  async markUnpaid(
    @Param('invoiceRefId', new ParseUUIDPipe({ version: '4' })) invoiceRefId: string,
    @Body() dto: MarkInvoicePaymentStatusDto,
    @Req() req?: RequestWithUser,
  ): Promise<AdminInvoiceListItemDto> {
    const userInfo = getUserFromRequest(req || ({} as RequestWithUser));

    if (!userInfo.userId) {
      throw new BadRequestException('User not authenticated');
    }

    return await this.invoiceAdminService.markUnpaidManual(invoiceRefId, userInfo.userId, dto);
  }

  @RequireScopes('invoices:admin')
  @Post('invoices/:invoiceRefId/write-off')
  async writeOff(
    @Param('invoiceRefId', new ParseUUIDPipe({ version: '4' })) invoiceRefId: string,
    @Body() dto: RecordInvoiceSettlementDto,
    @Req() req?: RequestWithUser,
  ): Promise<AdminInvoiceListItemDto> {
    const userInfo = getUserFromRequest(req || ({} as RequestWithUser));

    if (!userInfo.userId) {
      throw new BadRequestException('User not authenticated');
    }

    return await this.invoiceAdminService.writeOff(invoiceRefId, userInfo.userId, dto);
  }

  @RequireScopes('invoices:admin')
  @Post('invoices/:invoiceRefId/refund')
  async recordRefund(
    @Param('invoiceRefId', new ParseUUIDPipe({ version: '4' })) invoiceRefId: string,
    @Body() dto: RecordInvoiceSettlementDto,
    @Req() req?: RequestWithUser,
  ): Promise<AdminInvoiceListItemDto> {
    const userInfo = getUserFromRequest(req || ({} as RequestWithUser));

    if (!userInfo.userId) {
      throw new BadRequestException('User not authenticated');
    }

    return await this.invoiceAdminService.recordManualRefund(invoiceRefId, userInfo.userId, dto);
  }

  @RequireScopes('invoices:admin')
  @Get('invoices/:invoiceRefId/settlements')
  async listSettlements(
    @Param('invoiceRefId', new ParseUUIDPipe({ version: '4' })) invoiceRefId: string,
  ): Promise<InvoiceSettlementResponseDto[]> {
    return await this.invoiceAdminService.listSettlements(invoiceRefId);
  }

  @RequireScopes('invoices:admin')
  @Get('invoices/:invoiceRefId/einvoice')
  @Header('Content-Type', 'application/xml; charset=utf-8')
  async downloadInvoiceEinvoice(
    @Param('invoiceRefId', new ParseUUIDPipe({ version: '4' })) invoiceRefId: string,
    @Res({ passthrough: true }) res?: Response,
  ): Promise<StreamableFile> {
    const result = await this.invoiceService.getStructuredEinvoice(invoiceRefId);

    res?.setHeader('Content-Disposition', `attachment; filename="${result.fileName}"`);

    return new StreamableFile(Buffer.from(result.xml, 'utf8'));
  }

  /** Spools an invoice document (console); the file is downloaded from the spooler once the job completed. */
  @RequireScopes('invoices:admin', 'spooler:admin')
  @Post('invoices/:invoiceRefId/documents/spool')
  @HttpCode(202)
  async spoolInvoiceDocument(
    @Param('invoiceRefId', new ParseUUIDPipe({ version: '4' })) invoiceRefId: string,
    @Body() dto: InvoiceDocumentSpoolDto,
    @Req() req?: RequestWithUser,
  ): Promise<SpoolJobResponseDto> {
    return mapSpoolJob(
      await this.spoolDownloads.invoiceDocument(
        invoiceRefId,
        dto.variant,
        getUserFromRequest(req || ({} as RequestWithUser)).userId,
      ),
    );
  }

  @RequireScopes('invoices:admin')
  @Get('invoices/:invoiceRefId/pdf')
  async downloadInvoicePdf(
    @Param('invoiceRefId', new ParseUUIDPipe({ version: '4' })) invoiceRefId: string,
    @Res({ passthrough: true }) res?: Response,
  ): Promise<StreamableFile> {
    const invoice = await this.invoicesRepository.findById(invoiceRefId);

    if (!invoice) {
      throw new NotFoundException('Invoice not found');
    }

    const buffer = await this.invoiceService.getPdfBuffer(invoiceRefId, invoice.subscriptionId);
    const filename = `${invoice.invoiceNumber ?? invoiceRefId}.pdf`;

    res?.setHeader('Content-Disposition', `attachment; filename="${filename}"`);

    return new StreamableFile(buffer, { type: 'application/pdf' });
  }

  @RequireScopes('invoices:admin')
  @Get('invoices/:invoiceRefId/void-document/pdf')
  async downloadVoidDocumentPdf(
    @Param('invoiceRefId', new ParseUUIDPipe({ version: '4' })) invoiceRefId: string,
    @Res({ passthrough: true }) res?: Response,
  ): Promise<StreamableFile> {
    const invoice = await this.invoicesRepository.findById(invoiceRefId);

    if (!invoice) {
      throw new NotFoundException('Invoice not found');
    }

    const buffer = await this.invoiceService.getVoidPdfBuffer(invoiceRefId, invoice.subscriptionId);
    const filename = `${invoice.invoiceNumber ?? invoiceRefId}-void.pdf`;

    res?.setHeader('Content-Disposition', `attachment; filename="${filename}"`);

    return new StreamableFile(buffer, { type: 'application/pdf' });
  }

  @RequireScopes('invoices:admin')
  @Get('invoices/:invoiceRefId/effort-report/pdf')
  async downloadEffortReportPdf(
    @Param('invoiceRefId', new ParseUUIDPipe({ version: '4' })) invoiceRefId: string,
    @Res({ passthrough: true }) res?: Response,
  ): Promise<StreamableFile> {
    const invoice = await this.invoicesRepository.findById(invoiceRefId);

    if (!invoice) {
      throw new NotFoundException('Invoice not found');
    }

    const buffer = await this.invoiceService.getEffortReportPdfBuffer(invoiceRefId, invoice.subscriptionId);
    const filename = `effort-report-${invoice.invoiceNumber ?? invoiceRefId}.pdf`;

    res?.setHeader('Content-Disposition', `attachment; filename="${filename}"`);

    return new StreamableFile(buffer, { type: 'application/pdf' });
  }

  @RequireScopes('invoices:admin')
  @Get('invoices/:invoiceRefId/audit-logs')
  async listAuditLogs(
    @Param('invoiceRefId', new ParseUUIDPipe({ version: '4' })) invoiceRefId: string,
    @Query('limit', new ParseIntPipe({ optional: true })) limit?: number,
    @Query('offset', new ParseIntPipe({ optional: true })) offset?: number,
  ): Promise<PaginatedBillingAuditLogsResponseDto> {
    const result = await this.auditLogService.listForInvoice(invoiceRefId, limit ?? 20, offset ?? 0);

    return {
      items: result.items,
      total: result.total,
      limit: limit ?? 20,
      offset: offset ?? 0,
    };
  }

  @RequireScopes('billing:admin')
  @Get('statistics/summary')
  async getStatisticsSummary(
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('groupBy') groupBy?: 'day' | 'month',
    @Query('userId') userId?: string,
  ): Promise<BillingStatisticsSummaryDto> {
    const { fromDate, toDate } = this.parseDateRange(from, to);

    return await this.statisticsQueryService.getSummary({
      from: fromDate,
      to: toDate,
      groupBy: groupBy === 'month' ? 'month' : 'day',
      userId,
    });
  }

  @RequireScopes('billing:admin')
  @Get('statistics/by-product')
  async getStatisticsByProduct(
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('userId') userId?: string,
  ): Promise<BillingStatisticsByProductDto> {
    const { fromDate, toDate } = this.parseDateRange(from, to);

    return await this.statisticsQueryService.getByProduct({
      from: fromDate,
      to: toDate,
      userId,
    });
  }

  @RequireScopes('billing:admin')
  @Get('statistics/by-country')
  async getStatisticsByCountry(
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('userId') userId?: string,
  ): Promise<BillingStatisticsByCountryDto> {
    const { fromDate, toDate } = this.parseDateRange(from, to);

    return await this.statisticsQueryService.getByCountry({
      from: fromDate,
      to: toDate,
      userId,
    });
  }

  /** Dunning in the statistics column: charges collected and collection outcomes over time, open receivables by level. */
  @RequireScopes('billing:admin')
  @Get('statistics/dunning')
  async getStatisticsDunning(
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('groupBy') groupBy?: 'day' | 'month',
    @Query('userId') userId?: string,
  ): Promise<DunningStatisticsDto> {
    const { fromDate, toDate } = this.parseDateRange(from, to);

    if (userId !== undefined && !/^[0-9a-f-]{36}$/i.test(userId)) {
      throw new BadRequestException('userId must be a UUID');
    }

    return await this.dunningStatistics.getStatistics({
      from: fromDate,
      to: toDate,
      groupBy: groupBy === 'month' ? 'month' : 'day',
      userId,
    });
  }

  private parseDateRange(from?: string, to?: string): { fromDate: Date; toDate: Date } {
    const now = new Date();
    const defaultTo = now.toISOString().slice(0, 10);
    const defaultFromDate = new Date(now);

    defaultFromDate.setUTCDate(defaultFromDate.getUTCDate() - 30);
    const defaultFrom = defaultFromDate.toISOString().slice(0, 10);
    const fromDate = this.parseDateBoundary(from ?? defaultFrom, 'start');
    const toDate = this.parseDateBoundary(to ?? defaultTo, 'end');

    if (fromDate > toDate) {
      throw new BadRequestException('Invalid date range: from must be before to');
    }

    return { fromDate, toDate };
  }

  private parseDateBoundary(value: string, boundary: 'start' | 'end'): Date {
    const date = new Date(`${value}T${boundary === 'start' ? '00:00:00.000' : '23:59:59.999'}Z`);

    if (Number.isNaN(date.getTime())) {
      throw new BadRequestException('Invalid date range');
    }

    return date;
  }

  private requireAdminUserId(req?: RequestWithUser): string {
    const userInfo = getUserFromRequest(req || ({} as RequestWithUser));

    if (!userInfo.userId) {
      throw new BadRequestException('User not authenticated');
    }

    return userInfo.userId;
  }
}
