import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { getTenantIdOrDefault } from '@forepath/shared/backend/util-http-context';
import { incrementCounter } from '@forepath/shared/backend/util-otel/metrics';
import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';

import { CustomerType } from '../../constants/customer-type.constants';
import { DocumentDeliveryChannel } from '../../constants/document-delivery.constants';
import { InvoiceStatus, OPEN_OVERDUE_INVOICE_STATUSES } from '../../constants/invoice-status.constants';
import { SettlementDocumentType } from '../../constants/settlement.constants';
import { InvoiceEntity } from '../../entities/invoice.entity';
import { DunningEventsService } from '../../notifications/dunning/dunning-events.service';
import { ProfilesEventsService } from '../../notifications/profiles/profiles-events.service';
import { CustomerProfilesRepository } from '../../repositories/customer-profiles.repository';
import { InvoicesRepository } from '../../repositories/invoices.repository';
import { BillingAuditLogService } from '../../services/billing-audit-log.service';
import { BillingOutputLanguageService } from '../../services/billing-output-language.service';
import { DocumentSettlementService } from '../../services/document-settlement.service';
import { EurLimitService } from '../../services/eur-limit.service';
import { ServiceSuspensionService } from '../../services/service-suspension.service';
import { DocumentDeliveryService, type SpooledDeliveryChannel } from '../../spooler/document-delivery.service';
import { CustomerTrustScoreService } from '../../trust-score/customer-trust-score.service';
import { roundMoney } from '../../utils/settlement-state.util';
import {
  CollectionMode,
  DUNNING_COST_REIMBURSEMENT_MAX,
  DUNNING_FLAT_FEE_AMOUNT,
  DUNNING_NOTE_MAX_LENGTH,
  DunningCloseReason,
  DunningMode,
  DunningStatus,
  OPEN_DUNNING_STATUSES,
  type DunningLevelDefinition,
} from '../constants/dunning.constants';
import { DUNNING_ENQUEUE, type DunningEnqueuePort } from '../dunning-enqueue.token';
import { DunningCaseEntity } from '../entities/dunning-case.entity';
import type { DunningNoticeEntity } from '../entities/dunning-notice.entity';
import {
  DunningCasesRepository,
  DunningNoticesRepository,
  DunningNumberSequencesRepository,
} from '../repositories/dunning.repositories';
import { addDaysIso, isoDateOf } from '../utils/dunning-interest.util';

import { DunningCaseStore, casePayload } from './dunning-case-store.service';
import { DunningChargesService, type DunningChargesBreakdown } from './dunning-charges.service';
import { closeReasonFor } from './dunning-close-reason.util';
import { DunningConfigService } from './dunning-config.service';
import { DunningDocumentsService } from './dunning-documents.service';
import { DunningLevelsService, localizeDunningLevel } from './dunning-levels.service';
import { caseReachesThreshold } from './dunning-order-gate.service';
import { todayIso } from './dunning-today.util';

/**
 * Delivery when issuing a notice: emailed (spooled; customers preferring letters also get one) or issued only (sent
 * later, e.g. as a letter, or marked as sent).
 */
export type NoticeDeliveryChoice = 'email' | 'none';

export interface IssueNoticeOptions {
  actorUserId?: string | null;
  channel?: NoticeDeliveryChoice;
  /** Only issue when the next step is due (proposal release, automatic mode): a repeated call issues nothing. */
  requireDue?: boolean;
  /** Only issue this level (an "issue next notice" double submit must not issue two levels). */
  expectedLevel?: number;
}

/** Hands a case over to collection (implemented by `CollectionService`; registered to avoid a module cycle). */
export interface CollectionHandoverHandler {
  handOver(invoiceId: string, actorUserId: string | null): Promise<unknown>;
}

export { todayIso } from './dunning-today.util';

function cleanNote(value: string | null | undefined): string | null {
  // eslint-disable-next-line no-control-regex
  const cleaned = (value ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim();

  return cleaned ? cleaned.slice(0, DUNNING_NOTE_MAX_LENGTH) : null;
}

/**
 * Dunning engine. Each overdue invoice gets a case; levels are issued as numbered notices (proposal mode: released by
 * admins; automatic mode: by the job) until the last notice's deadline has passed, then the invoice is ready for the
 * collection handover. Charges (default interest, flat fee, documented costs) are tracked on the case and booked when
 * a payment exceeds the principal (see `DunningSettlementListener`). Every step is tenant-scoped.
 */
@Injectable()
export class DunningService {
  private readonly logger = new Logger(DunningService.name);
  private collectionHandover?: CollectionHandoverHandler;

  constructor(
    private readonly dataSource: DataSource,
    private readonly config: DunningConfigService,
    private readonly levels: DunningLevelsService,
    private readonly charges: DunningChargesService,
    private readonly cases: DunningCasesRepository,
    private readonly notices: DunningNoticesRepository,
    private readonly numbers: DunningNumberSequencesRepository,
    private readonly invoicesRepository: InvoicesRepository,
    private readonly customerProfilesRepository: CustomerProfilesRepository,
    private readonly settlements: DocumentSettlementService,
    private readonly documents: DunningDocumentsService,
    private readonly documentDelivery: DocumentDeliveryService,
    private readonly notifications: DunningEventsService,
    private readonly profileEvents: ProfilesEventsService,
    private readonly auditLog: BillingAuditLogService,
    private readonly suspension: ServiceSuspensionService,
    private readonly store: DunningCaseStore,
    @Optional() @Inject(DUNNING_ENQUEUE) private readonly enqueuer?: DunningEnqueuePort,
    @Optional() private readonly trustScore?: CustomerTrustScoreService,
    @Optional() private readonly eurLimits?: EurLimitService,
    @Optional() private readonly outputLanguage?: BillingOutputLanguageService,
  ) {}

  /**
   * Open balance in EUR for the `DUNNING_MIN_AMOUNT` limit (EUR): today's rate for foreign currencies, the
   * unconverted amount without a rate (dunning is never skipped because a rate is missing).
   */
  private async balanceInEur(invoice: InvoiceEntity): Promise<number> {
    const balance = Number(invoice.balanceDue);

    return this.eurLimits
      ? await this.eurLimits.toEurForComparison(balance, invoice.currency, 'dunning minimum')
      : balance;
  }

  /** A EUR charge in the invoice currency at the notice date (0 without a rate, logged). */
  private async eurChargeIn(
    eurAmount: number,
    invoice: InvoiceEntity,
    noticeDate: string,
    manager: EntityManager,
    label: string,
  ): Promise<number> {
    if (eurAmount <= 0) {
      return 0;
    }

    if ((invoice.currency ?? 'EUR').toUpperCase() === 'EUR') {
      return eurAmount;
    }

    const converted = this.eurLimits
      ? await this.eurLimits.eurToCurrency(eurAmount, invoice.currency, noticeDate, manager)
      : null;

    if (converted === null) {
      this.logger.warn(
        `Dunning ${label} of ${eurAmount.toFixed(2)} EUR left out for invoice ${invoice.id}: no ${invoice.currency.toUpperCase()} exchange rate on ${noticeDate}`,
      );

      return 0;
    }

    return converted;
  }

  registerCollectionHandover(handler: CollectionHandoverHandler): void {
    this.collectionHandover = handler;
  }

  /** Invoices of the current tenant the dunning job looks at (open past due, or with an open / suspending case). */
  async findInvoiceIdsForSync(limit: number, offset: number): Promise<string[]> {
    const rows: Array<{ id: string }> = await this.dataSource.query(
      `SELECT i.id
         FROM billing_invoices i
         JOIN users u ON u.id = i.user_id
        WHERE u.tenant_id = $1
          AND (
            (i.status IN ('issued', 'partially_paid', 'overdue') AND i.balance_due > 0 AND i.due_date < CURRENT_DATE)
            OR i.dunning_status IN ('active', 'paused', 'in_collection')
            OR EXISTS (
              SELECT 1 FROM billing_dunning_cases c
               WHERE c.invoice_id = i.id AND c.status = 'closed' AND c.services_suspended_at IS NOT NULL
            )
          )
        ORDER BY i.id
        LIMIT $2 OFFSET $3`,
      [getRequiredTenantId(), limit, offset],
    );

    return rows.map((row) => row.id);
  }

  /** Runs after commits that may have changed an invoice's dunning state (payments, voids). Never throws. */
  async scheduleSync(invoiceId: string, tenantId?: string | null, delayMs = 5_000): Promise<void> {
    try {
      await this.enqueuer?.enqueueInvoice({ tenantId: tenantId ?? getRequiredTenantId(), invoiceId }, { delayMs });
    } catch (error) {
      this.logger.warn(`Scheduling dunning sync for invoice ${invoiceId} failed: ${(error as Error).message}`);
    }
  }

  /**
   * Brings one invoice's dunning case up to date: opens a case for overdue invoices, closes it when the invoice is
   * settled, refreshes the interest snapshot, resumes expired pauses and runs due automatic steps (notice, handover,
   * service suspension / lifting).
   */
  async syncInvoice(invoiceId: string): Promise<void> {
    const invoice = await this.invoicesRepository.findById(invoiceId);

    if (!invoice) {
      return;
    }

    const today = todayIso();
    const cfg = this.config.getDunningConfig();
    let dunningCase = await this.cases.findByInvoiceId(invoiceId);
    const open = OPEN_OVERDUE_INVOICE_STATUSES.includes(invoice.status) && Number(invoice.balanceDue) > 0.005;

    if (!open) {
      if (dunningCase && OPEN_DUNNING_STATUSES.includes(dunningCase.status)) {
        dunningCase =
          (await this.store.mutate(invoiceId, async (locked, manager) => {
            if (OPEN_DUNNING_STATUSES.includes(locked.status)) {
              await this.store.close(locked, closeReasonFor(invoice.status), manager);
            }

            return false;
          })) ?? dunningCase;
      }

      if (dunningCase?.status === DunningStatus.CLOSED && dunningCase.servicesSuspendedAt) {
        await this.liftSuspensionsIfCleared(dunningCase.userId);
      }

      return;
    }

    if (dunningCase?.status === DunningStatus.IN_COLLECTION) {
      await this.refreshSnapshot(dunningCase, invoice, today);
      await this.evaluateSuspension(dunningCase);

      return;
    }

    const profile = await this.customerProfilesRepository.findByUserId(invoice.userId);
    const levels = await this.levels.getLevels();

    if (!dunningCase) {
      if (
        cfg.mode === DunningMode.OFF ||
        invoice.status !== InvoiceStatus.OVERDUE ||
        !invoice.dueDate ||
        (await this.balanceInEur(invoice)) < cfg.minAmount ||
        profile?.dunningBlocked
      ) {
        return;
      }

      dunningCase = await this.openCase(invoice, profile?.customerType ?? null, levels);

      if (!dunningCase) {
        return;
      }
    }

    if (dunningCase.status === DunningStatus.CLOSED) {
      // A payment reversal reopened a paid invoice: dunning continues with the next level.
      dunningCase =
        (await this.store.mutate(invoiceId, (locked) => {
          if (locked.status !== DunningStatus.CLOSED) {
            return false;
          }

          locked.status = DunningStatus.ACTIVE;
          locked.closedAt = null;
          locked.closeReason = null;
          locked.nextActionOn = today;
        })) ?? dunningCase;
    }

    if (dunningCase.status === DunningStatus.PAUSED && dunningCase.pausedUntil && dunningCase.pausedUntil <= today) {
      let resumed = false;

      dunningCase =
        (await this.store.mutate(invoiceId, (locked) => {
          if (locked.status !== DunningStatus.PAUSED || !locked.pausedUntil || locked.pausedUntil > today) {
            return false;
          }

          locked.status = DunningStatus.ACTIVE;
          locked.pausedUntil = null;
          locked.pauseReason = null;
          locked.nextActionOn = locked.nextActionOn && locked.nextActionOn > today ? locked.nextActionOn : today;
          resumed = true;
        })) ?? dunningCase;

      if (resumed) {
        this.notifications.publish('dunning_case.resumed', this.casePayload(dunningCase, invoice), invoice.userId);
      }
    }

    await this.refreshSnapshot(dunningCase, invoice, today);

    if (
      dunningCase.status === DunningStatus.ACTIVE &&
      !profile?.dunningBlocked &&
      cfg.mode !== DunningMode.OFF &&
      dunningCase.nextActionOn &&
      dunningCase.nextActionOn <= today
    ) {
      if (dunningCase.level < levels.length) {
        if (cfg.mode === DunningMode.AUTOMATIC) {
          await this.issueNextNotice(invoiceId, { actorUserId: null, channel: 'email', requireDue: true });
        }
      } else if (this.config.getCollectionConfig().mode === CollectionMode.AUTOMATIC && this.collectionHandover) {
        try {
          await this.collectionHandover.handOver(invoiceId, null);
        } catch (error) {
          this.logger.warn(`Automatic collection handover of invoice ${invoiceId} failed: ${(error as Error).message}`);
        }
      }
    }

    const current = await this.cases.findByInvoiceId(invoiceId);

    if (current) {
      await this.evaluateSuspension(current);
    }
  }

  /**
   * Issues the next notice of an invoice's case (admins: proposal release / "send next notice"; the job: automatic
   * mode). The notice freezes the amounts and texts; delivery runs through the spooler like invoices.
   */
  async issueNextNotice(invoiceId: string, options: IssueNoticeOptions = {}): Promise<DunningNoticeEntity> {
    const levels = await this.levels.getLevels();
    const cfg = this.config.getDunningConfig();
    const collection = this.config.getCollectionConfig();
    const today = todayIso();
    const invoice = await this.invoicesRepository.findByIdOrThrow(invoiceId);
    // The notice is written in the customer's language, frozen on the notice (regenerations reuse it).
    const language = (await this.outputLanguage?.forCustomer(invoice.userId)) ?? 'en';
    const { notice, dunningCase } = await this.dataSource.transaction(async (manager) => {
      const locked = await this.store.lockInvoiceAndCase(manager, invoiceId);

      if (!locked) {
        throw new BadRequestException('The invoice has no dunning case (it is not overdue yet)');
      }

      if (locked.status !== DunningStatus.ACTIVE) {
        throw new BadRequestException(`Dunning is ${locked.status.replace('_', ' ')} for this invoice`);
      }

      if (options.expectedLevel !== undefined && locked.level + 1 !== options.expectedLevel) {
        throw new ConflictException(`Notice level ${locked.level} has been issued meanwhile`);
      }

      if (options.requireDue && (!locked.nextActionOn || locked.nextActionOn > today)) {
        throw new ConflictException('The next notice is not due yet');
      }

      const fresh = await manager.getRepository(InvoiceEntity).findOneOrFail({ where: { id: invoiceId } });
      const principal = roundMoney(Number(fresh.balanceDue));

      if (!OPEN_OVERDUE_INVOICE_STATUSES.includes(fresh.status) || principal <= 0.005) {
        throw new BadRequestException('The invoice is settled; no notice is needed');
      }

      const next = locked.level + 1;

      if (next > levels.length) {
        throw new BadRequestException('All dunning levels have been issued; hand the invoice over to collection');
      }

      const definition = levels[next - 1];
      const texts = localizeDunningLevel(definition, language);
      const deadline = addDaysIso(today, definition.paymentDeadlineDays);

      if (next === 1 && !locked.defaultSince) {
        // Default starts with the first notice: interest accrues from the day after its deadline (conservative).
        locked.defaultSince = addDaysIso(deadline, 1);
        locked.interestRule = cfg.interest.rule;
        locked.interestFixedRate = cfg.interest.fixedRatePercent ?? null;
      }

      const inDefault = !!locked.defaultSince && locked.defaultSince <= today;
      const waived = !!locked.chargesWaivedAt;
      // Cost reimbursement (cap 5 EUR) and the § 288 (5) BGB flat fee (40 EUR) are EUR amounts: a foreign-currency
      // invoice is charged their equivalent at the notice date. Without a rate the charge is left out (the flat fee
      // then follows with a later notice).
      const cost =
        !waived && next >= 2
          ? await this.eurChargeIn(
              Math.min(DUNNING_COST_REIMBURSEMENT_MAX, roundMoney(definition.costReimbursement)),
              fresh,
              today,
              manager,
              'cost reimbursement',
            )
          : 0;
      const flatFee =
        !waived &&
        inDefault &&
        cfg.flatFeeBusiness &&
        locked.customerType === CustomerType.BUSINESS &&
        !locked.flatFeeApplied
          ? await this.eurChargeIn(DUNNING_FLAT_FEE_AMOUNT, fresh, today, manager, 'flat fee')
          : 0;

      locked.feesTotal = roundMoney(Number(locked.feesTotal) + cost + flatFee);
      locked.flatFeeApplied = locked.flatFeeApplied || flatFee > 0;

      const settlementRows = await this.settlements.listForDocument(SettlementDocumentType.INVOICE, invoiceId, manager);
      const breakdown = this.charges.compute(locked, fresh, settlementRows, today);
      const { number, numberScope } = await this.numbers.next('DUN', Number(today.slice(0, 4)), manager);
      const created = await this.notices.save(
        this.notices.create({
          caseId: locked.id,
          invoiceId,
          userId: fresh.userId,
          level: next,
          levelName: texts.name,
          number,
          numberScope,
          noticeDate: today,
          deadline,
          currency: fresh.currency,
          principalDue: principal,
          interestAmount: breakdown.interest,
          feesAmount: cost,
          flatFeeAmount: flatFee,
          chargesOpen: breakdown.open,
          totalDue: roundMoney(principal + breakdown.open),
          interestDetails: {
            rule: locked.interestRule ?? cfg.interest.rule,
            defaultSince: locked.defaultSince,
            segments: breakdown.calculation.segments,
          },
          introText: texts.introText,
          closingText: texts.closingText,
          language,
          createdByUserId: options.actorUserId ?? null,
        }),
        manager,
      );

      locked.level = next;
      locked.interestAccrued = breakdown.interest;
      locked.interestAccruedUntil = today;
      locked.nextActionOn =
        next < levels.length
          ? addDaysIso(deadline, Math.max(1, levels[next].daysAfterPrevious))
          : addDaysIso(deadline, 1 + collection.graceDays);
      await this.saveCase(locked, manager);

      return { notice: created, dunningCase: locked };
    });

    try {
      await this.documents.ensureNoticePdf(notice, { invoice, dunningCase });
    } catch (error) {
      // The PDF is generated again on download / send.
      this.logger.warn(`Notice ${notice.number}: PDF generation failed: ${(error as Error).message}`);
    }

    await this.auditLog.log({
      process: 'invoice.dunning_notice_issue',
      level: 'info',
      message: `Issued ${notice.levelName} ${notice.number}`,
      invoiceId,
      userId: invoice.userId,
      context: {
        noticeId: notice.id,
        level: notice.level,
        totalDue: notice.totalDue,
        chargesOpen: notice.chargesOpen,
        actorUserId: options.actorUserId ?? null,
      },
    });
    this.notifications.publish('dunning_notice.issued', this.noticePayload(notice, invoice), invoice.userId);
    incrementCounter('forepath.decabill', 'decabill.dunning.notices_issued', {
      tenant_id: getTenantIdOrDefault(),
      level: String(notice.level),
    });

    const channel = options.channel ?? 'email';

    if (channel !== 'none') {
      try {
        await this.documentDelivery.spoolDunningNotice(
          notice.id,
          DocumentDeliveryChannel.EMAIL,
          options.actorUserId ?? undefined,
        );
      } catch (error) {
        // Issued but not sent: listed as unsent (send again or mark as sent).
        await this.auditLog.log({
          process: 'invoice.dunning_notice_send',
          level: 'warn',
          message: `Notice ${notice.number} was not sent: ${(error as Error).message}`,
          invoiceId,
          userId: invoice.userId,
          context: { noticeId: notice.id, channel },
        });

        if (options.actorUserId) {
          throw error;
        }
      }
    }

    this.trustScore?.triggerRecomputeForUser(invoice.userId);
    await this.evaluateSuspension(dunningCase);

    return (await this.notices.findById(notice.id)) ?? notice;
  }

  /** Releases proposals: issues the next notice of each invoice (failures are reported per invoice). */
  async releaseProposals(
    invoiceIds: string[],
    options: IssueNoticeOptions,
  ): Promise<Array<{ invoiceId: string; noticeId?: string; noticeNumber?: string; error?: string }>> {
    const results: Array<{ invoiceId: string; noticeId?: string; noticeNumber?: string; error?: string }> = [];

    for (const invoiceId of [...new Set(invoiceIds)]) {
      try {
        // Releases only issue due proposals: a double submit or a race with the job cannot skip a waiting period.
        const notice = await this.issueNextNotice(invoiceId, { ...options, requireDue: true });

        results.push({ invoiceId, noticeId: notice.id, noticeNumber: notice.number });
      } catch (error) {
        results.push({ invoiceId, error: (error as Error).message });
      }
    }

    return results;
  }

  /** Sends an issued, unsent notice (email or letter) through the spooler. */
  async sendNotice(noticeId: string, channel: SpooledDeliveryChannel, actorUserId: string) {
    return await this.documentDelivery.spoolDunningNotice(noticeId, channel, actorUserId);
  }

  /** Records a delivery made outside Decabill (date of sending, not in the future and not before the notice). */
  async markNoticeSent(
    noticeId: string,
    sentAt: string | undefined,
    actorUserId: string,
  ): Promise<DunningNoticeEntity> {
    const notice = await this.notices.findById(noticeId);

    if (!notice) {
      throw new NotFoundException('Dunning notice not found');
    }

    const at = sentAt ? new Date(sentAt) : new Date();

    if (Number.isNaN(at.getTime()) || at.getTime() > Date.now() + 60_000) {
      throw new BadRequestException('The date of sending must not be in the future');
    }

    if (isoDateOf(at) < notice.noticeDate) {
      throw new BadRequestException('The date of sending must not be before the notice date');
    }

    if (!(await this.notices.claimDelivery(notice.id, at, DocumentDeliveryChannel.MANUAL))) {
      throw new BadRequestException('Dunning notice has already been sent');
    }

    await this.auditLog.log({
      process: 'invoice.dunning_notice_mark_sent',
      level: 'info',
      message: `Marked ${notice.number} as sent`,
      invoiceId: notice.invoiceId,
      userId: notice.userId,
      context: { noticeId: notice.id, sentAt: at.toISOString(), actorUserId },
    });
    this.notifications.publishDunningNoticeSent(notice, { channel: 'manual', sentAt: at });

    return (await this.notices.findById(noticeId)) ?? notice;
  }

  async pause(invoiceId: string, params: { until?: string | null; reason?: string | null; actorUserId: string }) {
    const today = todayIso();

    if (params.until && (!/^\d{4}-\d{2}-\d{2}$/.test(params.until) || params.until <= today)) {
      throw new BadRequestException('Pause until must be a date in the future');
    }

    await this.requireCase(invoiceId);

    const dunningCase = (await this.store.mutate(invoiceId, (locked) => {
      if (locked.status !== DunningStatus.ACTIVE) {
        throw new BadRequestException('Only active dunning can be paused');
      }

      locked.status = DunningStatus.PAUSED;
      locked.pausedUntil = params.until ?? null;
      locked.pauseReason = cleanNote(params.reason);
    })) as DunningCaseEntity;

    await this.logCase('invoice.dunning_pause', 'Dunning paused', dunningCase, params.actorUserId, {
      until: dunningCase.pausedUntil,
      reason: dunningCase.pauseReason,
    });
    this.notifications.publish('dunning_case.paused', this.casePayload(dunningCase), dunningCase.userId);

    // A paused case (dispute, payment plan) no longer keeps the customer's services suspended.
    if (dunningCase.servicesSuspendedAt) {
      await this.liftSuspensionsIfCleared(dunningCase.userId);
    }

    return dunningCase;
  }

  async resume(invoiceId: string, actorUserId: string) {
    await this.requireCase(invoiceId);

    const today = todayIso();
    const dunningCase = (await this.store.mutate(invoiceId, (locked) => {
      if (locked.status !== DunningStatus.PAUSED) {
        throw new BadRequestException('Dunning is not paused');
      }

      locked.status = DunningStatus.ACTIVE;
      locked.pausedUntil = null;
      locked.pauseReason = null;
      locked.nextActionOn = locked.nextActionOn && locked.nextActionOn > today ? locked.nextActionOn : today;
    })) as DunningCaseEntity;

    await this.logCase('invoice.dunning_resume', 'Dunning resumed', dunningCase, actorUserId, {});
    this.notifications.publish('dunning_case.resumed', this.casePayload(dunningCase), dunningCase.userId);

    return dunningCase;
  }

  /** Waives all open charges; no further interest or fees accrue for this invoice. */
  async waiveCharges(invoiceId: string, params: { note?: string | null; actorUserId: string }) {
    const invoice = await this.invoicesRepository.findByIdOrThrow(invoiceId);
    const today = todayIso();
    const result = await this.dataSource.transaction(async (manager) => {
      const locked = await this.store.lockInvoiceAndCase(manager, invoiceId);

      if (!locked) {
        throw new NotFoundException('The invoice has no dunning case');
      }

      if (locked.chargesWaivedAt) {
        throw new BadRequestException('The charges have already been waived');
      }

      const settlementRows = await this.settlements.listForDocument(SettlementDocumentType.INVOICE, invoiceId, manager);
      const breakdown = this.charges.compute(locked, invoice, settlementRows, today);

      locked.chargesWaived = roundMoney(Number(locked.chargesWaived) + breakdown.open);
      locked.chargesWaivedAt = new Date();
      locked.interestAccrued = breakdown.interest;
      locked.interestAccruedUntil = today;
      await this.saveCase(locked, manager);

      return { dunningCase: locked, waived: breakdown.open };
    });

    await this.logCase('invoice.dunning_waive', 'Dunning charges waived', result.dunningCase, params.actorUserId, {
      waived: result.waived,
      note: cleanNote(params.note),
    });
    this.notifications.publish(
      'dunning_case.charges_waived',
      { ...this.casePayload(result.dunningCase, invoice), waived: result.waived },
      invoice.userId,
    );

    return result.dunningCase;
  }

  /** Excludes / re-includes a customer from dunning (open cases stop advancing while excluded). */
  async setCustomerBlocked(userId: string, blocked: boolean, actorUserId: string): Promise<void> {
    const profile = await this.customerProfilesRepository.findByUserId(userId);

    if (!profile) {
      throw new NotFoundException('Customer profile not found');
    }

    await this.dataSource.query(`UPDATE billing_customer_profiles SET dunning_blocked = $1 WHERE id = $2`, [
      blocked,
      profile.id,
    ]);
    await this.auditLog.log({
      process: 'customer.dunning_block',
      level: 'info',
      message: blocked ? 'Customer excluded from dunning' : 'Customer included in dunning again',
      userId,
      context: { actorUserId, blocked },
    });
    this.profileEvents.publish('customer_profile.updated', { userId, dunningBlocked: blocked }, userId);
  }

  /** Current charges of a case (interest accrued until today). */
  async currentCharges(dunningCase: DunningCaseEntity, invoice: InvoiceEntity): Promise<DunningChargesBreakdown> {
    const settlementRows = await this.settlements.listForDocument(SettlementDocumentType.INVOICE, invoice.id);

    return this.charges.compute(dunningCase, invoice, settlementRows, todayIso());
  }

  /** Open dunning charges of an invoice (0 without a case); used for online payment and bank matching. */
  async openChargesForInvoice(invoice: InvoiceEntity): Promise<number> {
    const dunningCase = await this.cases.findByInvoiceId(invoice.id);

    if (!dunningCase || dunningCase.status === DunningStatus.CLOSED) {
      return 0;
    }

    return (await this.currentCharges(dunningCase, invoice)).open;
  }

  async listNotices(invoiceId: string): Promise<DunningNoticeEntity[]> {
    return await this.notices.findByInvoiceId(invoiceId);
  }

  /** Stored notice PDF (generated on demand). Customer access: pass `userId` (ownership is enforced). */
  async noticePdf(noticeId: string, userId?: string): Promise<{ notice: DunningNoticeEntity; content: Buffer }> {
    const notice = await this.notices.findById(noticeId);

    if (!notice || (userId && notice.userId !== userId)) {
      throw new NotFoundException('Dunning notice not found');
    }

    const storageKey = notice.pdfStorageKey ?? (await this.ensurePdf(notice));

    return { notice, content: await this.documents.readNoticePdf(storageKey) };
  }

  async ensurePdf(notice: DunningNoticeEntity): Promise<string> {
    if (notice.pdfStorageKey) {
      return notice.pdfStorageKey;
    }

    const invoice = await this.invoicesRepository.findByIdOrThrow(notice.invoiceId);
    const dunningCase = await this.cases.findById(notice.caseId);

    if (!dunningCase) {
      throw new NotFoundException('Dunning case not found');
    }

    return await this.documents.ensureNoticePdf(notice, { invoice, dunningCase });
  }

  async requireCase(invoiceId: string): Promise<DunningCaseEntity> {
    await this.invoicesRepository.findByIdOrThrow(invoiceId);

    const dunningCase = await this.cases.findByInvoiceId(invoiceId);

    if (!dunningCase) {
      throw new NotFoundException('The invoice has no dunning case');
    }

    return dunningCase;
  }

  /** Suspends the customer's services once a case reaches the tenant's suspension threshold. */
  async evaluateSuspension(dunningCase: DunningCaseEntity): Promise<void> {
    const threshold = this.config.getDunningConfig().suspensionThreshold;

    // Only advancing cases suspend (a paused case, e.g. a dispute, does not); excluded customers are never suspended.
    if (
      ![DunningStatus.ACTIVE, DunningStatus.IN_COLLECTION].includes(dunningCase.status) ||
      !caseReachesThreshold(dunningCase, threshold)
    ) {
      return;
    }

    if ((await this.customerProfilesRepository.findByUserId(dunningCase.userId))?.dunningBlocked) {
      return;
    }

    const since = dunningCase.servicesSuspendedAt ? new Date(dunningCase.servicesSuspendedAt) : null;
    // After the first suspension only services created since then follow (an admin may have lifted others on purpose).
    const count = await this.suspension.suspendCustomerForDunning(
      dunningCase.userId,
      `Dunning: invoice ${dunningCase.invoiceId} reached ${dunningCase.status === DunningStatus.IN_COLLECTION ? 'collection' : `level ${dunningCase.level}`}`,
      { createdAfter: since },
    );

    if (since) {
      return;
    }

    await this.dataSource.query(
      `UPDATE billing_dunning_cases SET services_suspended_at = now(), updated_at = now() WHERE id = $1`,
      [dunningCase.id],
    );
    dunningCase.servicesSuspendedAt = new Date();
    await this.logCase('invoice.dunning_suspend_services', 'Services suspended by dunning', dunningCase, null, {
      services: count,
    });
  }

  /** Lifts dunning suspensions when no advancing case of the customer reaches the threshold any more. */
  async liftSuspensionsIfCleared(userId: string): Promise<void> {
    const threshold = this.config.getDunningConfig().suspensionThreshold;
    const open = await this.cases.findOpenByUserId(userId);

    if (
      open.some(
        (dunningCase) =>
          [DunningStatus.ACTIVE, DunningStatus.IN_COLLECTION].includes(dunningCase.status) &&
          caseReachesThreshold(dunningCase, threshold),
      )
    ) {
      return;
    }

    const lifted = await this.suspension.liftDunningSuspensions(userId);

    // Every case of the customer may suspend again once it (again) reaches the threshold.
    await this.dataSource.query(
      `UPDATE billing_dunning_cases SET services_suspended_at = NULL, updated_at = now()
        WHERE user_id = $1 AND tenant_id = $2 AND services_suspended_at IS NOT NULL`,
      [userId, getRequiredTenantId()],
    );

    if (lifted > 0) {
      await this.auditLog.log({
        process: 'invoice.dunning_unsuspend_services',
        level: 'info',
        message: 'Dunning suspensions lifted',
        userId,
        context: { services: lifted },
      });
    }
  }

  /** Marks the case in collection (called by the collection service inside its transaction). */
  async markInCollection(manager: EntityManager, dunningCase: DunningCaseEntity, collectionCaseId: string) {
    dunningCase.status = DunningStatus.IN_COLLECTION;
    dunningCase.collectionCaseId = collectionCaseId;
    dunningCase.nextActionOn = null;
    await this.saveCase(dunningCase, manager);
  }

  /** After a collection case closed: back to paused dunning (claim still open) or closed. */
  async afterCollectionClosed(dunningCase: DunningCaseEntity, invoice: InvoiceEntity, reason: string | null) {
    const open = OPEN_OVERDUE_INVOICE_STATUSES.includes(invoice.status) && Number(invoice.balanceDue) > 0.005;
    const updated =
      (await this.store.mutate(dunningCase.invoiceId, async (locked, manager) => {
        if (locked.status !== DunningStatus.IN_COLLECTION) {
          return false;
        }

        if (!open) {
          await this.store.close(locked, DunningCloseReason.COLLECTION_CLOSED, manager);

          return false;
        }

        locked.status = DunningStatus.PAUSED;
        locked.pausedUntil = null;
        locked.pauseReason = cleanNote(reason ?? 'Withdrawn from collection');
        locked.nextActionOn = null;
      })) ?? dunningCase;

    if (updated.servicesSuspendedAt) {
      await this.liftSuspensionsIfCleared(updated.userId);
    }
  }

  async close(dunningCase: DunningCaseEntity, reason: DunningCloseReason, manager?: EntityManager): Promise<void> {
    await this.store.close(dunningCase, reason, manager);
  }

  async saveCase(dunningCase: DunningCaseEntity, manager?: EntityManager): Promise<DunningCaseEntity> {
    return await this.store.save(dunningCase, manager);
  }

  casePayload(dunningCase: DunningCaseEntity, invoice?: InvoiceEntity): Record<string, unknown> {
    return casePayload(dunningCase, invoice);
  }

  private noticePayload(notice: DunningNoticeEntity, invoice: InvoiceEntity): Record<string, unknown> {
    return {
      noticeId: notice.id,
      noticeNumber: notice.number,
      invoiceId: invoice.id,
      invoiceNumber: invoice.invoiceNumber ?? null,
      level: notice.level,
      levelName: notice.levelName,
      noticeDate: notice.noticeDate,
      deadline: notice.deadline,
      currency: notice.currency,
      principalDue: notice.principalDue,
      chargesOpen: notice.chargesOpen,
      totalDue: notice.totalDue,
    };
  }

  private async openCase(
    invoice: InvoiceEntity,
    profileCustomerType: CustomerType | null,
    levels: DunningLevelDefinition[],
  ): Promise<DunningCaseEntity | null> {
    const dueDate = isoDateOf(invoice.dueDate as Date | string);
    const created = this.cases.create({
      invoiceId: invoice.id,
      userId: invoice.userId,
      status: DunningStatus.ACTIVE,
      level: 0,
      nextActionOn: addDaysIso(dueDate, Math.max(1, levels[0]?.daysAfterPrevious ?? 1)),
      customerType: invoice.buyerCustomerType ?? profileCustomerType ?? null,
      currency: invoice.currency,
    });

    try {
      const saved = await this.saveCase(created);

      await this.logCase('invoice.dunning_open', 'Dunning case opened', saved, null, {
        nextActionOn: saved.nextActionOn,
      });

      return saved;
    } catch (error) {
      // Concurrent sync created it (unique invoice id).
      this.logger.debug(`Dunning case for invoice ${invoice.id} exists: ${(error as Error).message}`);

      return await this.cases.findByInvoiceId(invoice.id);
    }
  }

  private async refreshSnapshot(dunningCase: DunningCaseEntity, invoice: InvoiceEntity, today: string) {
    if (!dunningCase.defaultSince || dunningCase.interestAccruedUntil === today) {
      return;
    }

    const breakdown = await this.currentCharges(dunningCase, invoice);

    await this.dataSource.query(
      `UPDATE billing_dunning_cases SET interest_accrued = $1, interest_accrued_until = $2, updated_at = now()
        WHERE id = $3`,
      [breakdown.interest, today, dunningCase.id],
    );
    dunningCase.interestAccrued = breakdown.interest;
    dunningCase.interestAccruedUntil = today;
  }

  private async logCase(
    process: string,
    message: string,
    dunningCase: DunningCaseEntity,
    actorUserId: string | null,
    context: Record<string, unknown>,
  ): Promise<void> {
    await this.auditLog.log({
      process,
      level: 'info',
      message,
      invoiceId: dunningCase.invoiceId,
      userId: dunningCase.userId,
      context: { caseId: dunningCase.id, level: dunningCase.level, actorUserId, ...context },
    });
  }
}
