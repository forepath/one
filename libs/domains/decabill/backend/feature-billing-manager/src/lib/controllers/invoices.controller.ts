import { mergeUnconverted, type ExchangeRatesApi, EXCHANGE_RATES } from '@decabill/tax-currency-api';
import {
  ensureAdminForForeignRecord,
  getUserFromRequest,
  type RequestWithUser,
} from '@forepath/decabill/backend/util-billing-access';
import { RequireScopes, SignedIn, UserRole, UsersRoles } from '@forepath/identity/backend';
import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Header,
  NotFoundException,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  Res,
  StreamableFile,
  Inject,
} from '@nestjs/common';
import type { Response } from 'express';
import { type EntityManager } from 'typeorm';

import { getMinCheckoutPaymentAmount } from '../constants/payment-amount.constants';
import { FxUnconvertedAmountDto } from '../dto/admin-billing.dto';
import { CreateInvoiceDto } from '../dto/create-invoice.dto';
import { InvoiceDetailResponseDto } from '../dto/invoice-detail-response.dto';
import { InitiatePaymentResponseDto, InvoiceResponseDto } from '../dto/invoice-response.dto';
import { OfferProfileSummaryService } from '../offers/services/offer-profile-summary.service';
import { InvoicesRepository } from '../repositories/invoices.repository';
import { SubscriptionsRepository } from '../repositories/subscriptions.repository';
import { UsersBillingDayRepository } from '../repositories/users-billing-day.repository';
import { InvoiceCreationService } from '../services/invoice-creation.service';
import { InvoiceService } from '../services/invoice.service';
import { PaymentOrchestrationService } from '../services/payment-orchestration.service';
import { SubscriptionService } from '../services/subscription.service';

export class InvoicesSummaryResponseDto {
  openOverdueCount!: number;
  /** Open balance in `currency` (today's rate). */
  openOverdueTotal!: number;
  billingDayOfMonth!: number;
  /** Unbilled usage (EUR) in `currency` (today's rate). */
  unbilledTotal!: number;
  /** ISO 4217 code of `openOverdueTotal` and `unbilledTotal` (the tenant's functional currency). */
  currency!: string;
  /** Amounts left out of the totals (no exchange rate), per original currency. */
  unconverted!: FxUnconvertedAmountDto[];
  /** Minimum payable amount, in `minCheckoutPaymentCurrency`. */
  minCheckoutPaymentAmount!: number;
  /** ISO 4217 code of `minCheckoutPaymentAmount` (always EUR; other invoice currencies compare at today's rate). */
  minCheckoutPaymentCurrency!: string;
  pendingOffersCount!: number;
  /** Size of the invoice history (pager total when no search is applied). */
  historyCount!: number;
}

@SignedIn()
@Controller('invoices')
export class InvoicesController {
  constructor(
    private readonly invoiceService: InvoiceService,
    private readonly invoiceCreationService: InvoiceCreationService,
    private readonly invoicesRepository: InvoicesRepository,
    private readonly subscriptionService: SubscriptionService,
    private readonly usersBillingDayRepository: UsersBillingDayRepository,
    private readonly paymentOrchestrationService: PaymentOrchestrationService,
    private readonly subscriptionsRepository: SubscriptionsRepository,
    private readonly offerProfileSummaryService: OfferProfileSummaryService,
    @Inject(EXCHANGE_RATES) private readonly fx: ExchangeRatesApi<EntityManager>,
  ) {}

  @RequireScopes('invoices:read')
  @Get('summary')
  async getSummary(@Req() req?: RequestWithUser): Promise<InvoicesSummaryResponseDto> {
    const userInfo = getUserFromRequest(req || ({} as RequestWithUser));

    if (!userInfo.userId) {
      throw new BadRequestException('User not authenticated');
    }

    const currency = this.fx.functionalCurrency();
    const [summary, billingDayOfMonth, unbilledByCurrency, offerCounts, historyCount] = await Promise.all([
      this.invoicesRepository.findOpenOverdueSummaryByUserId(userInfo.userId, currency),
      this.usersBillingDayRepository.getEffectiveBillingDayForUser(userInfo.userId),
      this.invoiceCreationService.getUnbilledTotalsForUser(userInfo.userId),
      this.offerProfileSummaryService.getCustomerCounts(userInfo.userId),
      this.invoicesRepository.countHistoryByUserId(userInfo.userId),
    ]);
    // Unbilled usage is in the currencies of the subscriptions: shown in the functional currency at today's rate.
    const batch = this.fx.batch(currency);
    const today = new Date().toISOString().slice(0, 10);
    let unbilledTotal = 0;

    for (const entry of unbilledByCurrency) {
      unbilledTotal += (await batch.convert(entry.amount, entry.currency, today)) ?? 0;
    }

    unbilledTotal = Math.round(unbilledTotal * 100) / 100;

    return {
      openOverdueCount: summary.count,
      openOverdueTotal: summary.totalBalance,
      billingDayOfMonth,
      unbilledTotal,
      currency,
      unconverted: mergeUnconverted(summary.unconverted, batch.unconverted()),
      minCheckoutPaymentAmount: getMinCheckoutPaymentAmount(),
      minCheckoutPaymentCurrency: 'EUR',
      pendingOffersCount: offerCounts.pendingOffersCount,
      historyCount,
    };
  }

  @RequireScopes('invoices:read')
  @Get('open-overdue')
  async listOpenOverdue(
    @Req() req?: RequestWithUser,
    @Query('search') search?: string,
    @Query('limit', new ParseIntPipe({ optional: true })) limit?: number,
    @Query('offset', new ParseIntPipe({ optional: true })) offset?: number,
  ): Promise<InvoiceResponseDto[]> {
    const userInfo = getUserFromRequest(req || ({} as RequestWithUser));

    if (!userInfo.userId) {
      throw new BadRequestException('User not authenticated');
    }

    const rows = await this.invoicesRepository.findOpenOverdueByUserId(userInfo.userId, {
      search,
      limit,
      offset,
    });

    await this.invoiceService.primePaymentLimits(rows);

    return rows.map((row) => this.invoiceService.mapToResponse(row, row.subscription?.number));
  }

  @RequireScopes('invoices:read')
  @Get('history')
  async listHistory(
    @Req() req?: RequestWithUser,
    @Query('search') search?: string,
    @Query('limit', new ParseIntPipe({ optional: true })) limit?: number,
    @Query('offset', new ParseIntPipe({ optional: true })) offset?: number,
  ): Promise<InvoiceResponseDto[]> {
    const userInfo = getUserFromRequest(req || ({} as RequestWithUser));

    if (!userInfo.userId) {
      throw new BadRequestException('User not authenticated');
    }

    const rows = await this.invoicesRepository.findHistoryByUserId(userInfo.userId, {
      search,
      limit,
      offset,
    });

    await this.invoiceService.primePaymentLimits(rows);

    return rows.map((row) => this.invoiceService.mapToResponse(row, row.subscription?.number));
  }

  @RequireScopes('invoices:read')
  @Get('ref/:invoiceRefId')
  async getDetailByRef(
    @Param('invoiceRefId', new ParseUUIDPipe({ version: '4' })) invoiceRefId: string,
    @Req() req?: RequestWithUser,
  ): Promise<InvoiceDetailResponseDto> {
    const userInfo = getUserFromRequest(req || ({} as RequestWithUser));

    if (!userInfo.userId) {
      throw new BadRequestException('User not authenticated');
    }

    return await this.invoiceService.getDetailForUser(invoiceRefId, userInfo.userId);
  }

  @RequireScopes('invoices:read')
  @Get('ref/:invoiceRefId/pdf')
  async downloadPdfByRef(
    @Param('invoiceRefId', new ParseUUIDPipe({ version: '4' })) invoiceRefId: string,
    @Req() req?: RequestWithUser,
    @Res({ passthrough: true }) res?: Response,
  ): Promise<StreamableFile> {
    const userInfo = getUserFromRequest(req || ({} as RequestWithUser));

    if (!userInfo.userId) {
      throw new BadRequestException('User not authenticated');
    }

    const invoice = await this.invoicesRepository.findByIdForUser(invoiceRefId, userInfo.userId);

    if (!invoice) {
      throw new NotFoundException('Invoice not found');
    }

    const buffer = await this.invoiceService.getPdfBufferForUser(invoiceRefId, userInfo.userId);
    const filename = `${invoice.invoiceNumber ?? invoiceRefId}.pdf`;

    res?.setHeader('Content-Disposition', `attachment; filename="${filename}"`);

    return new StreamableFile(buffer, { type: 'application/pdf' });
  }

  @RequireScopes('invoices:read')
  @Get('ref/:invoiceRefId/einvoice')
  @Header('Content-Type', 'application/xml; charset=utf-8')
  async downloadEinvoiceByRef(
    @Param('invoiceRefId', new ParseUUIDPipe({ version: '4' })) invoiceRefId: string,
    @Req() req?: RequestWithUser,
    @Res({ passthrough: true }) res?: Response,
  ): Promise<StreamableFile> {
    const userInfo = getUserFromRequest(req || ({} as RequestWithUser));

    if (!userInfo.userId) {
      throw new BadRequestException('User not authenticated');
    }

    const result = await this.invoiceService.getStructuredEinvoiceForUser(invoiceRefId, userInfo.userId);

    res?.setHeader('Content-Disposition', `attachment; filename="${result.fileName}"`);

    return new StreamableFile(Buffer.from(result.xml, 'utf8'));
  }

  @RequireScopes('invoices:read')
  @Get('ref/:invoiceRefId/void-document/pdf')
  async downloadVoidDocumentPdfByRef(
    @Param('invoiceRefId', new ParseUUIDPipe({ version: '4' })) invoiceRefId: string,
    @Req() req?: RequestWithUser,
    @Res({ passthrough: true }) res?: Response,
  ): Promise<StreamableFile> {
    const userInfo = getUserFromRequest(req || ({} as RequestWithUser));

    if (!userInfo.userId) {
      throw new BadRequestException('User not authenticated');
    }

    const invoice = await this.invoicesRepository.findByIdForUser(invoiceRefId, userInfo.userId);

    if (!invoice) {
      throw new NotFoundException('Invoice not found');
    }

    const buffer = await this.invoiceService.getVoidPdfBufferForUser(invoiceRefId, userInfo.userId);
    const filename = `${invoice.invoiceNumber ?? invoiceRefId}-void.pdf`;

    res?.setHeader('Content-Disposition', `attachment; filename="${filename}"`);

    return new StreamableFile(buffer, { type: 'application/pdf' });
  }

  @RequireScopes('invoices:read')
  @Get('ref/:invoiceRefId/effort-report/pdf')
  async downloadEffortReportPdfByRef(
    @Param('invoiceRefId', new ParseUUIDPipe({ version: '4' })) invoiceRefId: string,
    @Req() req?: RequestWithUser,
    @Res({ passthrough: true }) res?: Response,
  ): Promise<StreamableFile> {
    const userInfo = getUserFromRequest(req || ({} as RequestWithUser));

    if (!userInfo.userId) {
      throw new BadRequestException('User not authenticated');
    }

    const invoice = await this.invoicesRepository.findByIdForUser(invoiceRefId, userInfo.userId);

    if (!invoice) {
      throw new NotFoundException('Invoice not found');
    }

    const buffer = await this.invoiceService.getEffortReportPdfBufferForUser(invoiceRefId, userInfo.userId);
    const filename = `effort-report-${invoice.invoiceNumber ?? invoiceRefId}.pdf`;

    res?.setHeader('Content-Disposition', `attachment; filename="${filename}"`);

    return new StreamableFile(buffer, { type: 'application/pdf' });
  }

  @RequireScopes('invoices:write')
  @Post('ref/:invoiceRefId/pay')
  async initiatePaymentByRef(
    @Param('invoiceRefId', new ParseUUIDPipe({ version: '4' })) invoiceRefId: string,
    @Req() req?: RequestWithUser,
  ): Promise<InitiatePaymentResponseDto> {
    const userInfo = getUserFromRequest(req || ({} as RequestWithUser));

    if (!userInfo.userId) {
      throw new BadRequestException('User not authenticated');
    }

    return await this.paymentOrchestrationService.initiatePaymentForUser(invoiceRefId, userInfo.userId);
  }

  @RequireScopes('invoices:read')
  @Get(':subscriptionId')
  async list(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Req() req?: RequestWithUser,
  ): Promise<InvoiceResponseDto[]> {
    const userInfo = getUserFromRequest(req || ({} as RequestWithUser));

    if (!userInfo.userId) {
      throw new BadRequestException('User not authenticated');
    }

    await this.subscriptionService.getSubscription(subscriptionId, userInfo.userId);
    const rows = await this.invoicesRepository.findBySubscription(userInfo.userId, subscriptionId);

    await this.invoiceService.primePaymentLimits(rows);

    return rows.map((row) => this.invoiceService.mapToResponse(row));
  }

  @RequireScopes('invoices:read')
  @Get(':subscriptionId/ref/:invoiceRefId')
  async getDetail(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Param('invoiceRefId', new ParseUUIDPipe({ version: '4' })) invoiceRefId: string,
    @Req() req?: RequestWithUser,
  ): Promise<InvoiceDetailResponseDto> {
    const userInfo = getUserFromRequest(req || ({} as RequestWithUser));

    if (!userInfo.userId) {
      throw new BadRequestException('User not authenticated');
    }

    await this.subscriptionService.getSubscription(subscriptionId, userInfo.userId);

    return await this.invoiceService.getDetail(invoiceRefId, subscriptionId);
  }

  @RequireScopes('invoices:read')
  @Get(':subscriptionId/ref/:invoiceRefId/pdf')
  async downloadPdf(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Param('invoiceRefId', new ParseUUIDPipe({ version: '4' })) invoiceRefId: string,
    @Req() req?: RequestWithUser,
    @Res({ passthrough: true }) res?: Response,
  ): Promise<StreamableFile> {
    const userInfo = getUserFromRequest(req || ({} as RequestWithUser));

    if (!userInfo.userId) {
      throw new BadRequestException('User not authenticated');
    }

    const subscription = await this.subscriptionsRepository.findByIdOrThrow(subscriptionId);

    if (subscription.userId !== userInfo.userId) {
      ensureAdminForForeignRecord(userInfo, 'invoices:admin');
    }

    const invoice = await this.invoicesRepository.findByIdAndSubscriptionId(invoiceRefId, subscriptionId);

    if (!invoice) {
      throw new NotFoundException('Invoice not found');
    }

    const buffer = await this.invoiceService.getPdfBuffer(invoiceRefId, subscriptionId);
    const filename = `${invoice.invoiceNumber ?? invoiceRefId}.pdf`;

    res?.setHeader('Content-Disposition', `attachment; filename="${filename}"`);

    return new StreamableFile(buffer, { type: 'application/pdf' });
  }

  @RequireScopes('invoices:read')
  @Get(':subscriptionId/ref/:invoiceRefId/void-document/pdf')
  async downloadVoidDocumentPdf(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Param('invoiceRefId', new ParseUUIDPipe({ version: '4' })) invoiceRefId: string,
    @Req() req?: RequestWithUser,
    @Res({ passthrough: true }) res?: Response,
  ): Promise<StreamableFile> {
    const userInfo = getUserFromRequest(req || ({} as RequestWithUser));

    if (!userInfo.userId) {
      throw new BadRequestException('User not authenticated');
    }

    const subscription = await this.subscriptionsRepository.findByIdOrThrow(subscriptionId);

    if (subscription.userId !== userInfo.userId) {
      ensureAdminForForeignRecord(userInfo, 'invoices:admin');
    }

    const invoice = await this.invoicesRepository.findByIdAndSubscriptionId(invoiceRefId, subscriptionId);

    if (!invoice) {
      throw new NotFoundException('Invoice not found');
    }

    const buffer = await this.invoiceService.getVoidPdfBuffer(invoiceRefId, subscriptionId);
    const filename = `${invoice.invoiceNumber ?? invoiceRefId}-void.pdf`;

    res?.setHeader('Content-Disposition', `attachment; filename="${filename}"`);

    return new StreamableFile(buffer, { type: 'application/pdf' });
  }

  @RequireScopes('invoices:read')
  @Get(':subscriptionId/ref/:invoiceRefId/effort-report/pdf')
  async downloadEffortReportPdf(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Param('invoiceRefId', new ParseUUIDPipe({ version: '4' })) invoiceRefId: string,
    @Req() req?: RequestWithUser,
    @Res({ passthrough: true }) res?: Response,
  ): Promise<StreamableFile> {
    const userInfo = getUserFromRequest(req || ({} as RequestWithUser));

    if (!userInfo.userId) {
      throw new BadRequestException('User not authenticated');
    }

    const subscription = await this.subscriptionsRepository.findByIdOrThrow(subscriptionId);

    if (subscription.userId !== userInfo.userId) {
      ensureAdminForForeignRecord(userInfo, 'invoices:admin');
    }

    const invoice = await this.invoicesRepository.findByIdAndSubscriptionId(invoiceRefId, subscriptionId);

    if (!invoice) {
      throw new NotFoundException('Invoice not found');
    }

    const buffer = await this.invoiceService.getEffortReportPdfBuffer(invoiceRefId, subscriptionId);
    const filename = `effort-report-${invoice.invoiceNumber ?? invoiceRefId}.pdf`;

    res?.setHeader('Content-Disposition', `attachment; filename="${filename}"`);

    return new StreamableFile(buffer, { type: 'application/pdf' });
  }

  @RequireScopes('invoices:admin')
  @Post(':subscriptionId')
  @UsersRoles(UserRole.ADMIN, UserRole.MANAGER)
  async create(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Body() dto: CreateInvoiceDto,
    @Req() req?: RequestWithUser,
  ) {
    const userInfo = getUserFromRequest(req || ({} as RequestWithUser));

    if (!userInfo.userId) {
      throw new BadRequestException('User not authenticated');
    }

    const subscription = await this.subscriptionsRepository.findByIdOrThrow(subscriptionId);

    if (subscription.userId !== userInfo.userId) {
      ensureAdminForForeignRecord(userInfo, 'invoices:admin');
    }

    return await this.invoiceCreationService.createInvoice(subscriptionId, subscription.userId, dto.description, {
      billUntil: new Date(),
    });
  }

  @RequireScopes('invoices:admin')
  @Post(':subscriptionId/ref/:invoiceRefId/void')
  @UsersRoles(UserRole.ADMIN, UserRole.MANAGER)
  async voidInvoice(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Param('invoiceRefId', new ParseUUIDPipe({ version: '4' })) invoiceRefId: string,
    @Req() req?: RequestWithUser,
  ): Promise<InvoiceResponseDto> {
    const userInfo = getUserFromRequest(req || ({} as RequestWithUser));

    if (!userInfo.userId) {
      throw new BadRequestException('User not authenticated');
    }

    const subscription = await this.subscriptionsRepository.findByIdOrThrow(subscriptionId);

    if (subscription.userId !== userInfo.userId) {
      ensureAdminForForeignRecord(userInfo, 'invoices:admin');
    }

    const voided = await this.invoiceService.voidInvoice(invoiceRefId, subscriptionId, userInfo.userId, {
      adminUserId: userInfo.userId,
    });

    await this.invoiceService.primePaymentLimits([voided]);

    return this.invoiceService.mapToResponse(voided);
  }

  @RequireScopes('invoices:write')
  @Post(':subscriptionId/ref/:invoiceRefId/pay')
  async initiatePayment(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Param('invoiceRefId', new ParseUUIDPipe({ version: '4' })) invoiceRefId: string,
    @Req() req?: RequestWithUser,
  ): Promise<InitiatePaymentResponseDto> {
    const userInfo = getUserFromRequest(req || ({} as RequestWithUser));

    if (!userInfo.userId) {
      throw new BadRequestException('User not authenticated');
    }

    await this.subscriptionService.getSubscription(subscriptionId, userInfo.userId);

    return await this.paymentOrchestrationService.initiatePayment(invoiceRefId, subscriptionId, userInfo.userId);
  }
}
