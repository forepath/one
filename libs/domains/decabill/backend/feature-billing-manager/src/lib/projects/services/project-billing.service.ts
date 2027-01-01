import { outputFormatter, type OutputLanguage } from '@forepath/shared/backend';
import { formatCurrencyAmount, minBillableAmount } from '@forepath/shared/shared/util-currency';
import { BadRequestException, ConflictException, Injectable, Optional } from '@nestjs/common';
import { DataSource } from 'typeorm';

import { DeliverableDocumentType, DocumentDeliveryChannel } from '../../constants/document-delivery.constants';
import { TaxCategory } from '../../constants/tax-category.constants';
import { shouldNotify } from '../../dto/document-delivery.dto';
import { BillingEmailPublisher } from '../../email/billing-email.publisher';
import { BillingNotificationPublisher } from '../../notifications/billing-notification.publisher';
import { InvoicesRepository } from '../../repositories/invoices.repository';
import { SubscriptionsRepository } from '../../repositories/subscriptions.repository';
import { BillingAuditLogService } from '../../services/billing-audit-log.service';
import { BillingOutputLanguageService } from '../../services/billing-output-language.service';
import { CustomerProfilesService } from '../../services/customer-profiles.service';
import { EurLimitService } from '../../services/eur-limit.service';
import { InvoiceIssuanceService } from '../../services/invoice-issuance.service';
import { InvoiceTaxContextService } from '../../services/invoice-tax-context.service';
import { InvoiceService } from '../../services/invoice.service';
import { TaxCalculationService } from '../../services/tax-calculation.service';
import type { LineItemInput } from '../../services/tax-calculation.service';
import { PreferredLetterService } from '../../spooler/preferred-letter.service';
import { hasCustomerReferences, pickCustomerReferences } from '../../utils/customer-reference.utils';
import { customerLineLanguage, DEFAULT_LINE_LANGUAGE, lineText } from '../../utils/line-text.util';
import { mapManualInvoiceLineItemsToInputs } from '../../utils/map-manual-invoice-line-items.util';
import type { BillProjectTimeDto, BillProjectTimeResponseDto, ProjectUnbilledTimeBoundsDto } from '../dto/project.dto';
import type { ProjectTimeEntryEntity } from '../entities/project-time-entry.entity';
import type { ProjectEntity } from '../entities/project.entity';
import { ProjectPricingModel } from '../entities/project.enums';
import { ProjectTimeEntriesRepository } from '../repositories/project-time-entries.repository';
import { ProjectsRepository, type ProjectTravelTripRow } from '../repositories/projects.repository';
import { withProjectBillTimeLock } from '../utils/project-bill-time-lock.util';
import { resolveProjectBillTimeRange } from '../utils/project-bill-time-range.utils';
import { formatProjectEffortReportRange } from '../utils/project-effort-report-format.util';
import {
  computeProjectTimeCharge,
  projectChargesTravel,
  toProjectPricingTerms,
  type ProjectTimeCharge,
} from '../utils/project-pricing.utils';

import { ProjectBillingTermsService, projectInBillingTerms } from './project-billing-terms.service';
import { ProjectBoardSummaryService } from './project-board-summary.service';
import { ProjectEffortReportService } from './project-effort-report.service';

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
    private readonly projectEffortReportService: ProjectEffortReportService,
    @Optional() private readonly preferredLetter?: PreferredLetterService,
    @Optional() private readonly eurLimits?: EurLimitService,
    @Optional() private readonly notifications?: BillingNotificationPublisher,
    @Optional() private readonly billingTerms?: ProjectBillingTermsService,
    @Optional() private readonly languages?: BillingOutputLanguageService,
  ) {}

  async getUnbilledTimeBounds(projectId: string): Promise<ProjectUnbilledTimeBoundsDto> {
    const project = await this.projectsRepository.findByIdOrThrow(projectId);
    const bounds = await this.timeEntriesRepository.findUnbilledTimeBounds(projectId);
    const travel =
      projectChargesTravel(project) && typeof this.projectsRepository.unbilledTravelBounds === 'function'
        ? await this.projectsRepository.unbilledTravelBounds(projectId)
        : { from: null, to: null, count: 0 };
    const min = (a?: Date | null, b?: Date | null) => (!a ? (b ?? null) : !b ? a : a < b ? a : b);
    const max = (a?: Date | null, b?: Date | null) => (!a ? (b ?? null) : !b ? a : a > b ? a : b);
    // The modal shows what the next bill charges: currency and rates in the billing currency (when resolvable).
    const [resolved] = this.billingTerms ? await this.billingTerms.resolveMany([project]) : [];

    return {
      from: min(bounds.from, travel.from),
      to: max(bounds.to, travel.to),
      entryCount: bounds.entryCount,
      tripCount: travel.count,
      ...(resolved
        ? {
            billingCurrency: resolved.currency,
            billingRates: resolved.terms
              ? {
                  hourlyRateNet: resolved.terms.hourlyRateNet,
                  travelPricePerKmNet: resolved.terms.travelPricePerKmNet,
                  travelPricePerHourNet: resolved.terms.travelPricePerHourNet,
                  priceLimitNet: resolved.terms.priceLimitNet,
                }
              : null,
          }
        : {}),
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
    const storedProject = await this.projectsRepository.findByIdOrThrow(projectId);
    // Billed in the customer's currency, frozen by the first bill (explicit rate, else the base rate at the rate of
    // the day); throws 400 when no exchange rate exists yet.
    const terms = this.billingTerms ? await this.billingTerms.resolve(storedProject) : null;
    const lockedProject = terms ? projectInBillingTerms(storedProject, terms) : storedProject;
    const includeTime = dto.includeTime !== false;
    // Travel is billed only when the project charges it (price per km and / or per hour driven).
    const includeTravel =
      dto.includeTravel !== false &&
      projectChargesTravel(lockedProject) &&
      typeof this.projectsRepository.findUnbilledTripsInRangeForUpdate === 'function';
    const { entries, trips } = await this.dataSource.transaction(async (manager) => ({
      entries: includeTime
        ? await this.timeEntriesRepository.findUnbilledByProjectInRangeForUpdate(projectId, from, to, manager)
        : [],
      trips: includeTravel
        ? await this.projectsRepository.findUnbilledTripsInRangeForUpdate(projectId, from, to, manager)
        : [],
    }));

    if (entries.length === 0 && trips.length === 0) {
      throw new BadRequestException(
        includeTravel ? 'No unbilled time entries or trips in range' : 'No unbilled time entries in range',
      );
    }

    const billedMinutes = entries.reduce((sum, e) => sum + e.durationMinutes, 0);
    const charge = computeProjectTimeCharge(toProjectPricingTerms(lockedProject), billedMinutes, dto.amountNet);
    const customLineInputs = mapManualInvoiceLineItemsToInputs(dto.lineItems ?? []);
    // Generated line texts (effort range, travel) in the language the invoice is issued in (frozen on issue).
    const language = await customerLineLanguage(this.languages, project.userId);
    const timeLine =
      entries.length > 0 ? buildProjectTimeLineInput(lockedProject, charge, billedMinutes, from, to, language) : null;
    const travel = buildProjectTravelLines(lockedProject, trips, from, to, language);

    if (!timeLine && customLineInputs.length === 0 && travel.lines.length === 0) {
      if (entries.length === 0) {
        throw new BadRequestException('No billable effort in range');
      }

      return await this.coverEntriesByExhaustedPriceLimit(lockedProject, adminUserId, entries, billedMinutes, from, to);
    }

    const lineInputs = [...(timeLine ? [timeLine] : []), ...travel.lines, ...customLineInputs];
    const taxContext = await this.invoiceTaxContextService.resolveForUser(project.userId);
    const totals = this.taxCalculationService.computeLines(lineInputs, {
      taxTreatment: taxContext.treatment,
      forceChargeNonEuIssuerEuB2b: taxContext.forceChargeNonEuIssuerEuB2b,
    });

    if (totals.subtotalNet < minBillableAmount(lockedProject.currency)) {
      throw new BadRequestException('Billable amount below minimum');
    }

    // The minimum payable amount is in EUR: the project currency is compared at today's rate.
    const limits = this.eurLimits ?? UNCONVERTED_LIMITS;

    if (totals.totalGross > 0 && !(await limits.meetsMinCheckoutPayment(totals.totalGross, lockedProject.currency))) {
      const minimum = await limits.minCheckoutPaymentIn(lockedProject.currency);
      const currency = (lockedProject.currency ?? 'EUR').toUpperCase();

      throw new BadRequestException(
        `Billable amount is below the minimum payment amount of ${formatCurrencyAmount(minimum, currency)}${currency === 'EUR' ? '' : ` ${currency}`}`,
      );
    }

    const draft = await this.invoiceService.createDraft({
      userId: project.userId,
      projectId: project.id,
      subscriptionId: dto.subscriptionId,
      currency: lockedProject.currency,
      lineInputs,
      note: dto.note,
      language,
      // The project's references; a project billed into a subscription keeps its own (empty: the subscription's).
      customerReferences: hasCustomerReferences(storedProject) ? pickCustomerReferences(storedProject) : undefined,
    });
    const issued = await this.invoiceIssuanceService.issueDraft(draft.id, { skipNotification: true });
    const billedAt = new Date();
    const markedCount = await this.timeEntriesRepository.markBilled(
      projectId,
      entries.map((e) => e.id),
      issued.id,
      billedAt,
    );
    const markedTrips =
      trips.length > 0
        ? await this.projectsRepository.markTripsBilled(
            projectId,
            travel.perTrip,
            issued.id,
            billedAt,
            travel.kmRateNet,
            travel.hourRateNet,
          )
        : 0;

    if (markedCount !== entries.length || markedTrips !== trips.length) {
      await this.invoiceService.voidInvoice(
        issued.id,
        issued.subscriptionId,
        adminUserId,
        { process: 'project.bill_time', reason: 'concurrent_bill_abort' },
        { skipNotification: true },
      );

      throw new ConflictException(
        'Time entries or trips were billed concurrently; the duplicate invoice was voided automatically',
      );
    }

    // The first bill freezes the billing currency and its rate (later bills and the price limit use the same basis).
    if (terms && !terms.frozen) {
      await this.projectsRepository.freezeBillingCurrency(projectId, terms.currency, terms.fxRate, terms.fxRateDate);
    }

    const timeAmountNet = timeLine ? Number(totals.lines[0]?.lineNet ?? 0) : 0;
    const travelAmountNet = totals.lines
      .slice(timeLine ? 1 : 0, (timeLine ? 1 : 0) + travel.lines.length)
      .reduce((sum, line) => sum + Number(line.lineNet ?? 0), 0);

    if (timeAmountNet > 0) {
      await this.projectsRepository.incrementBilledAmountNet(projectId, timeAmountNet);
    }

    const effortReportStorageKey = await this.projectEffortReportService.generateAndStoreForBilling(
      issued,
      project,
      entries,
      from,
      to,
      trips,
    );
    const issuedWithEffortReport = await this.invoicesRepository.update(issued.id, { effortReportStorageKey });

    if (!issuedWithEffortReport.pdfStorageKey) {
      throw new BadRequestException('Issued invoice is missing PDF storage key');
    }

    // One email with the invoice and its effort report, unless the admin bills silently (send later from the invoice).
    const notifyCustomer = shouldNotify(dto.notifyCustomer);

    if (
      notifyCustomer &&
      (await this.billingEmailPublisher.publishInvoiceIssued(
        issuedWithEffortReport,
        issuedWithEffortReport.pdfStorageKey,
      ))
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
      message: trips.length > 0 ? 'Admin billed project effort (time and travel)' : 'Admin billed project time',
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
        billedTripCount: trips.length,
        travelKm: travel.km,
        travelMinutes: travel.minutes,
        travelAmountNet,
      },
    });

    await this.projectBoardSummary.emitSummaryChanged(project);

    const result = {
      invoiceId: issued.id,
      invoiceNumber: issued.invoiceNumber,
      billedMinutes,
      amountNet: totals.subtotalNet,
      billedTripCount: trips.length,
      travelKm: travel.km,
      travelMinutes: travel.minutes,
      travelAmountNet: Math.round(travelAmountNet * 100) / 100,
      currency: lockedProject.currency,
    };

    try {
      this.notifications?.publish(
        'project.effort_billed',
        {
          projectId,
          ...result,
          timeAmountNet,
          hourlyRateNet: Number(lockedProject.hourlyRateNet),
          travelPricePerKmNet: lockedProject.travelPricePerKmNet ?? null,
          travelPricePerHourNet: lockedProject.travelPricePerHourNet ?? null,
          from: from.toISOString(),
          to: to.toISOString(),
        },
        project.userId,
      );
    } catch {
      // Webhooks are best effort.
    }

    return result;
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
  language: OutputLanguage = DEFAULT_LINE_LANGUAGE,
): LineItemInput | null {
  const label = `${project.name} (${formatProjectEffortReportRange(from, to, language)})`;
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

  return {
    description:
      model === ProjectPricingModel.FIXED
        ? lineText(language, 'projectFixedPrice', { label })
        : lineText(language, 'projectCapped', { label, hours: outputFormatter(language).number(hours, 2) }),
    quantity: 1,
    unitPriceNet: charge.amountNet,
    taxCategory: TaxCategory.STANDARD,
  };
}

export interface ProjectTravelBilling {
  lines: LineItemInput[];
  perTrip: Array<{ id: string; amountNet: number }>;
  km: number;
  minutes: number;
  kmRateNet: number | null;
  hourRateNet: number | null;
}

/**
 * Travel lines of a bill effort run: kilometres × price per km and hours driven × price per hour (each only when the
 * price is set and the quantity is positive). Charged on top of capped / fixed prices. Each trip keeps its share.
 */
export function buildProjectTravelLines(
  project: ProjectEntity,
  trips: ProjectTravelTripRow[],
  from: Date,
  to: Date,
  language: OutputLanguage = DEFAULT_LINE_LANGUAGE,
): ProjectTravelBilling {
  const kmRateNet = project.travelPricePerKmNet != null ? Number(project.travelPricePerKmNet) : null;
  const hourRateNet = project.travelPricePerHourNet != null ? Number(project.travelPricePerHourNet) : null;
  const km = trips.reduce((sum, trip) => sum + trip.distanceKm, 0);
  const minutes = trips.reduce((sum, trip) => sum + trip.durationMinutes, 0);
  const label = `${project.name} (${formatProjectEffortReportRange(from, to, language)})`;
  const count = lineText(language, 'trips', { count: trips.length });
  const lines: LineItemInput[] = [];

  if (trips.length > 0 && kmRateNet !== null && km > 0) {
    lines.push({
      description: lineText(language, 'travelDistance', { label, trips: count }),
      quantity: km,
      unitPriceNet: kmRateNet,
      taxCategory: TaxCategory.STANDARD,
    });
  }

  if (trips.length > 0 && hourRateNet !== null && minutes > 0) {
    lines.push({
      description: lineText(language, 'travelTime', { label, trips: count }),
      quantity: Math.round((minutes / 60) * 10_000) / 10_000,
      unitPriceNet: hourRateNet,
      taxCategory: TaxCategory.STANDARD,
    });
  }

  return {
    lines,
    perTrip: trips.map((trip) => ({
      id: trip.id,
      amountNet:
        Math.round((trip.distanceKm * (kmRateNet ?? 0) + (trip.durationMinutes / 60) * (hourRateNet ?? 0)) * 100) / 100,
    })),
    km,
    minutes,
    kmRateNet,
    hourRateNet,
  };
}
