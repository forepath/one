import { BadRequestException, ConflictException, Injectable, Optional } from '@nestjs/common';
import { DataSource } from 'typeorm';

import { DeliverableDocumentType, DocumentDeliveryChannel } from '../../constants/document-delivery.constants';
import { TaxCategory } from '../../constants/tax-category.constants';
import { shouldNotify } from '../../dto/document-delivery.dto';
import { BillingEmailPublisher } from '../../email/billing-email.publisher';
import { InvoicesRepository } from '../../repositories/invoices.repository';
import { SubscriptionsRepository } from '../../repositories/subscriptions.repository';
import { BillingAuditLogService } from '../../services/billing-audit-log.service';
import { CustomerProfilesService } from '../../services/customer-profiles.service';
import { EurLimitService } from '../../services/eur-limit.service';
import { InvoiceIssuanceService } from '../../services/invoice-issuance.service';
import { InvoiceTaxContextService } from '../../services/invoice-tax-context.service';
import { InvoiceService } from '../../services/invoice.service';
import { TaxCalculationService } from '../../services/tax-calculation.service';
import type { LineItemInput } from '../../services/tax-calculation.service';
import { PreferredLetterService } from '../../spooler/preferred-letter.service';
import { formatCurrencyAmount, minBillableAmount } from '../../utils/currency-amount.util';
import { mapManualInvoiceLineItemsToInputs } from '../../utils/map-manual-invoice-line-items.util';
import type { BillProjectTimeDto, BillProjectTimeResponseDto, ProjectUnbilledTimeBoundsDto } from '../dto/project.dto';
import type { ProjectTimeEntryEntity } from '../entities/project-time-entry.entity';
import type { ProjectEntity } from '../entities/project.entity';
import { ProjectPricingModel } from '../entities/project.enums';
import { ProjectTimeEntriesRepository } from '../repositories/project-time-entries.repository';
import { ProjectsRepository } from '../repositories/projects.repository';
import { withProjectBillTimeLock } from '../utils/project-bill-time-lock.util';
import { resolveProjectBillTimeRange } from '../utils/project-bill-time-range.utils';
import {
  computeProjectTimeCharge,
  toProjectPricingTerms,
  type ProjectTimeCharge,
} from '../utils/project-pricing.utils';
import { formatProjectTimeReportRange } from '../utils/project-time-report-format.util';

import { ProjectBoardSummaryService } from './project-board-summary.service';
import { ProjectTimeReportService } from './project-time-report.service';

/** Without the injected service (unit tests) limits compare unconverted amounts. */
const UNCONVERTED_LIMITS = new EurLimitService();

@Injectable()
export class ProjectBillingService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly projectsRepository: ProjectsRepository,
    private readonly timeEntriesRepository: ProjectTimeEntriesRepository,
    private readonly subscriptionsRepository: SubscriptionsRepository,
    private readonly invoicesRepository: InvoicesRepository,
    private readonly customerProfilesService: CustomerProfilesService,
    private readonly invoiceService: InvoiceService,
    private readonly invoiceIssuanceService: InvoiceIssuanceService,
    private readonly billingEmailPublisher: BillingEmailPublisher,
    private readonly taxCalculationService: TaxCalculationService,
    private readonly invoiceTaxContextService: InvoiceTaxContextService,
    private readonly auditLog: BillingAuditLogService,
    private readonly projectBoardSummary: ProjectBoardSummaryService,
    private readonly projectTimeReportService: ProjectTimeReportService,
    @Optional() private readonly preferredLetter?: PreferredLetterService,
    @Optional() private readonly eurLimits?: EurLimitService,
  ) {}

  async getUnbilledTimeBounds(projectId: string): Promise<ProjectUnbilledTimeBoundsDto> {
    await this.projectsRepository.findByIdOrThrow(projectId);

    const bounds = await this.timeEntriesRepository.findUnbilledTimeBounds(projectId);

    return {
      from: bounds.from,
      to: bounds.to,
      entryCount: bounds.entryCount,
    };
  }

  async billUnbilledTime(
    projectId: string,
    adminUserId: string,
    dto: BillProjectTimeDto,
  ): Promise<BillProjectTimeResponseDto> {
    const { from, to } = resolveProjectBillTimeRange(new Date(dto.from), new Date(dto.to));
    const project = await this.projectsRepository.findByIdOrThrow(projectId);
    const profile = await this.customerProfilesService.getByUserId(project.userId);

    if (!this.customerProfilesService.isProfileComplete(profile)) {
      throw new BadRequestException('Assigned customer profile is incomplete');
    }

    if (dto.subscriptionId) {
      const subscription = await this.subscriptionsRepository.findByIdOrThrow(dto.subscriptionId);

      if (subscription.userId !== project.userId) {
        throw new BadRequestException('Subscription does not belong to user');
      }
    }

    return await withProjectBillTimeLock(this.dataSource, projectId, async () =>
      this.billUnbilledTimeWithinLock(projectId, adminUserId, dto, project, from, to),
    );
  }

  private async billUnbilledTimeWithinLock(
    projectId: string,
    adminUserId: string,
    dto: BillProjectTimeDto,
    project: Awaited<ReturnType<ProjectsRepository['findByIdOrThrow']>>,
    from: Date,
    to: Date,
  ): Promise<BillProjectTimeResponseDto> {
    // Re-read inside the lock: the billed amount drives the cap / fixed-price remainder.
    const lockedProject = await this.projectsRepository.findByIdOrThrow(projectId);
    const entries = await this.dataSource.transaction((manager) =>
      this.timeEntriesRepository.findUnbilledByProjectInRangeForUpdate(projectId, from, to, manager),
    );

    if (entries.length === 0) {
      throw new BadRequestException('No unbilled time entries in range');
    }

    const billedMinutes = entries.reduce((sum, e) => sum + e.durationMinutes, 0);
    const charge = computeProjectTimeCharge(toProjectPricingTerms(lockedProject), billedMinutes, dto.amountNet);
    const customLineInputs = mapManualInvoiceLineItemsToInputs(dto.lineItems ?? []);
    const timeLine = buildProjectTimeLineInput(lockedProject, charge, billedMinutes, from, to);

    if (!timeLine && customLineInputs.length === 0) {
      return await this.coverEntriesByExhaustedPriceLimit(lockedProject, adminUserId, entries, billedMinutes, from, to);
    }

    const lineInputs = [...(timeLine ? [timeLine] : []), ...customLineInputs];
    const taxContext = await this.invoiceTaxContextService.resolveForUser(project.userId);
    const totals = this.taxCalculationService.computeLines(lineInputs, {
      taxTreatment: taxContext.treatment,
      forceChargeNonEuIssuerEuB2b: taxContext.forceChargeNonEuIssuerEuB2b,
    });

    if (totals.subtotalNet < minBillableAmount(project.currency)) {
      throw new BadRequestException('Billable amount below minimum');
    }

    // The minimum payable amount is in EUR: the project currency is compared at today's rate.
    const limits = this.eurLimits ?? UNCONVERTED_LIMITS;

    if (totals.totalGross > 0 && !(await limits.meetsMinCheckoutPayment(totals.totalGross, project.currency))) {
      const minimum = await limits.minCheckoutPaymentIn(project.currency);
      const currency = (project.currency ?? 'EUR').toUpperCase();

      throw new BadRequestException(
        `Billable amount is below the minimum payment amount of ${formatCurrencyAmount(minimum, currency)}${currency === 'EUR' ? '' : ` ${currency}`}`,
      );
    }

    const draft = await this.invoiceService.createDraft({
      userId: project.userId,
      projectId: project.id,
      subscriptionId: dto.subscriptionId,
      currency: project.currency,
      lineInputs,
      note: dto.note,
    });
    const issued = await this.invoiceIssuanceService.issueDraft(draft.id, { skipNotification: true });
    const billedAt = new Date();
    const markedCount = await this.timeEntriesRepository.markBilled(
      projectId,
      entries.map((e) => e.id),
      issued.id,
      billedAt,
    );

    if (markedCount !== entries.length) {
      await this.invoiceService.voidInvoice(
        issued.id,
        issued.subscriptionId,
        adminUserId,
        { process: 'project.bill_time', reason: 'concurrent_bill_abort' },
        { skipNotification: true },
      );

      throw new ConflictException(
        'Time entries were billed concurrently; the duplicate invoice was voided automatically',
      );
    }

    const timeAmountNet = timeLine ? Number(totals.lines[0]?.lineNet ?? 0) : 0;

    if (timeAmountNet > 0) {
      await this.projectsRepository.incrementBilledAmountNet(projectId, timeAmountNet);
    }

    const timeReportStorageKey = await this.projectTimeReportService.generateAndStoreForBilling(
      issued,
      project,
      entries,
      from,
      to,
    );
    const issuedWithTimeReport = await this.invoicesRepository.update(issued.id, { timeReportStorageKey });

    if (!issuedWithTimeReport.pdfStorageKey) {
      throw new BadRequestException('Issued invoice is missing PDF storage key');
    }

    // One email with the invoice and its time report, unless the admin bills silently (send later from the invoice).
    const notifyCustomer = shouldNotify(dto.notifyCustomer);

    if (
      notifyCustomer &&
      (await this.billingEmailPublisher.publishInvoiceIssued(issuedWithTimeReport, issuedWithTimeReport.pdfStorageKey))
    ) {
      await this.invoicesRepository.update(issued.id, { sentAt: new Date(), sentVia: DocumentDeliveryChannel.EMAIL });
    }

    if (notifyCustomer) {
      // Customers who prefer letters also get it posted (in addition to the email).
      await this.preferredLetter?.sendIfPreferred({
        documentType: DeliverableDocumentType.INVOICE,
        documentId: issued.id,
        documentNumber: issued.invoiceNumber ?? issued.id,
        userId: issued.userId,
        adminUserId,
      });
    }

    await this.auditLog.log({
      process: 'project.bill_time',
      level: 'info',
      message: 'Admin billed project time',
      invoiceId: issued.id,
      userId: project.userId,
      context: {
        adminUserId,
        projectId,
        billedMinutes,
        amountNet: totals.subtotalNet,
        timeAmountNet,
        pricingModel: lockedProject.pricingModel,
        capApplied: charge.capApplied,
        from: from.toISOString(),
        to: to.toISOString(),
        subscriptionId: dto.subscriptionId,
        customLineItemCount: customLineInputs.length,
        notifyCustomer,
      },
    });

    await this.projectBoardSummary.emitSummaryChanged(project);

    return {
      invoiceId: issued.id,
      invoiceNumber: issued.invoiceNumber,
      billedMinutes,
      amountNet: totals.subtotalNet,
    };
  }

  /**
   * The maximum / fixed price is fully invoiced: further time is covered by it. Entries are marked billed without an
   * invoice so they no longer count as open (and the project can be archived / deleted).
   */
  private async coverEntriesByExhaustedPriceLimit(
    project: ProjectEntity,
    adminUserId: string,
    entries: ProjectTimeEntryEntity[],
    billedMinutes: number,
    from: Date,
    to: Date,
  ): Promise<BillProjectTimeResponseDto> {
    const markedCount = await this.timeEntriesRepository.markBilled(
      project.id,
      entries.map((e) => e.id),
      null,
      new Date(),
    );

    if (markedCount !== entries.length) {
      throw new ConflictException('Time entries were billed concurrently');
    }

    await this.auditLog.log({
      process: 'project.bill_time',
      level: 'info',
      message: 'Project time covered by exhausted price limit',
      userId: project.userId,
      context: {
        adminUserId,
        projectId: project.id,
        billedMinutes,
        amountNet: 0,
        pricingModel: project.pricingModel,
        priceLimitNet: Number(project.priceLimitNet ?? 0),
        from: from.toISOString(),
        to: to.toISOString(),
      },
    });

    await this.projectBoardSummary.emitSummaryChanged(project);

    return { invoiceId: null, billedMinutes, amountNet: 0 };
  }
}

/** First invoice line for billed project time; null when nothing is left under the maximum / fixed price. */
function buildProjectTimeLineInput(
  project: ProjectEntity,
  charge: ProjectTimeCharge,
  billedMinutes: number,
  from: Date,
  to: Date,
): LineItemInput | null {
  const label = `${project.name} (${formatProjectTimeReportRange(from, to)})`;
  const hours = billedMinutes / 60;
  const model = project.pricingModel ?? ProjectPricingModel.HOURLY;

  if (model === ProjectPricingModel.HOURLY || (model === ProjectPricingModel.CAPPED && !charge.capApplied)) {
    return {
      description: label,
      quantity: hours,
      unitPriceNet: Number(project.hourlyRateNet),
      taxCategory: TaxCategory.STANDARD,
    };
  }

  if (charge.amountNet < minBillableAmount(project.currency)) {
    return null;
  }

  const suffix =
    model === ProjectPricingModel.FIXED ? 'fixed price' : `${hours.toFixed(2)} h, capped at the maximum price`;

  return {
    description: `${label} – ${suffix}`,
    quantity: 1,
    unitPriceNet: charge.amountNet,
    taxCategory: TaxCategory.STANDARD,
  };
}
