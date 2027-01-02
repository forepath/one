import {
  CollectionCaseOutcome,
  CollectionProviderError,
  type CollectionProviderEvent,
} from '@forepath/decabill/backend/util-contributor-host';
import { getTenantIdOrDefault, runWithTenantId } from '@forepath/shared/backend/util-http-context';
import { incrementCounter } from '@forepath/shared/backend/util-otel/metrics';
import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleInit,
  Optional,
  UnauthorizedException,
} from '@nestjs/common';
import { DataSource } from 'typeorm';

import { ACCOUNTING_POSTING_PORT, type AccountingPostingPort } from '../../accounting/ports/accounting-posting.port';
import { OPEN_OVERDUE_INVOICE_STATUSES, SETTLED_INVOICE_STATUSES } from '../../constants/invoice-status.constants';
import { SettlementDocumentType, SettlementSource, SettlementType } from '../../constants/settlement.constants';
import { InvoiceEntity } from '../../entities/invoice.entity';
import { DunningEventsService } from '../../notifications/dunning/dunning-events.service';
import { InvoicesEventsService } from '../../notifications/invoices/invoices-events.service';
import { InvoicesRepository } from '../../repositories/invoices.repository';
import { BillingAuditLogService } from '../../services/billing-audit-log.service';
import { BillingOutputLanguageService } from '../../services/billing-output-language.service';
import { DocumentSettlementService } from '../../services/document-settlement.service';
import { CustomerTrustScoreService } from '../../trust-score/customer-trust-score.service';
import { roundMoney } from '../../utils/settlement-state.util';
import { CollectionProviderFactory } from '../collection-providers/collection-provider.factory';
import {
  COLLECTION_NOTE_MAX_LENGTH,
  CollectionCaseEventType,
  CollectionCaseStatus,
} from '../constants/collection.constants';
import { DunningStatus } from '../constants/dunning.constants';
import type { CollectionCaseEntity } from '../entities/collection-case.entity';
import {
  CollectionCasesRepository,
  DunningCasesRepository,
  DunningNoticesRepository,
  DunningNumberSequencesRepository,
} from '../repositories/dunning.repositories';

import { DunningCaseStore } from './dunning-case-store.service';
import { DunningChargesService } from './dunning-charges.service';
import { DunningConfigService } from './dunning-config.service';
import { DunningDocumentsService } from './dunning-documents.service';
import { DunningService, todayIso } from './dunning.service';

export interface RecordPayoutInput {
  /** Collected from the debtor (gross; applied to the invoice). */
  amount: number;
  /** Retained by the agency (booked as collection costs). */
  commission?: number;
  occurredAt?: string;
  /** Agency statement / payout reference (idempotency: one payout per reference). */
  reference?: string | null;
  note?: string | null;
}

export interface CloseCollectionInput {
  outcome: CollectionCaseOutcome;
  note?: string | null;
}

function cleanNote(value: string | null | undefined): string | null {
  // eslint-disable-next-line no-control-regex
  const cleaned = (value ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim();

  return cleaned ? cleaned.slice(0, COLLECTION_NOTE_MAX_LENGTH) : null;
}

/**
 * Collection handover: invoices whose last dunning deadline has passed are handed over to the tenant's collection
 * provider (built-in `manual`: case file for any agency). The case file is stored through the signed file archive;
 * payouts are applied to the invoice as payments (excess settles the dunning charges, the agency's commission is booked
 * as collection costs) and closing a case as uncollectible writes the rest off.
 */
@Injectable()
export class CollectionService implements OnModuleInit {
  private readonly logger = new Logger(CollectionService.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly providers: CollectionProviderFactory,
    private readonly config: DunningConfigService,
    private readonly collectionCases: CollectionCasesRepository,
    private readonly dunningCases: DunningCasesRepository,
    private readonly notices: DunningNoticesRepository,
    private readonly numbers: DunningNumberSequencesRepository,
    private readonly invoicesRepository: InvoicesRepository,
    private readonly settlements: DocumentSettlementService,
    private readonly charges: DunningChargesService,
    private readonly documents: DunningDocumentsService,
    private readonly dunning: DunningService,
    private readonly store: DunningCaseStore,
    private readonly notifications: DunningEventsService,
    private readonly invoiceEvents: InvoicesEventsService,
    private readonly auditLog: BillingAuditLogService,
    @Optional() @Inject(ACCOUNTING_POSTING_PORT) private readonly postingPort?: AccountingPostingPort,
    @Optional() private readonly trustScore?: CustomerTrustScoreService,
    @Optional() private readonly outputLanguage?: BillingOutputLanguageService,
  ) {}

  onModuleInit(): void {
    this.dunning.registerCollectionHandover(this);
  }

  /** Whether the current tenant can hand over (a registered, configured default provider). */
  availability(): { available: boolean; provider: string; providerName: string | null } {
    const type = this.providers.resolveDefaultType();
    const provider = this.providers.getDefaultConfiguredProvider();

    return { available: !!provider, provider: type, providerName: provider?.getDisplayName() ?? null };
  }

  /**
   * Hands an invoice over to collection. Requires an issued notice whose deadline has passed (the customer is in
   * default); the case file is built and submitted right after the handover was recorded.
   */
  async handOver(invoiceId: string, actorUserId: string | null): Promise<CollectionCaseEntity> {
    const provider = this.providers.getDefaultConfiguredProvider();

    if (!provider) {
      throw new BadRequestException('No collection provider is configured for this tenant');
    }

    const invoice = await this.invoicesRepository.findByIdOrThrow(invoiceId);
    const today = todayIso();
    const { collectionAgency, created } = await this.dataSource.transaction(async (manager) => {
      const dunningCase = await this.store.lockInvoiceAndCase(manager, invoiceId);

      if (!dunningCase || ![DunningStatus.ACTIVE, DunningStatus.PAUSED].includes(dunningCase.status)) {
        throw new BadRequestException('Only invoices in active or paused dunning can be handed over');
      }

      const notices = await this.notices.findByCaseId(dunningCase.id, manager);
      const last = notices[notices.length - 1];

      if (!last || last.deadline >= today) {
        throw new BadRequestException(
          'Hand over only after a dunning notice was issued and its payment deadline has passed',
        );
      }

      if (await this.collectionCases.findOpenByInvoiceId(invoiceId, manager)) {
        throw new ConflictException('The invoice is already in collection');
      }

      const fresh = await manager.getRepository(InvoiceEntity).findOneOrFail({ where: { id: invoiceId } });
      const principal = roundMoney(Number(fresh.balanceDue));

      if (!OPEN_OVERDUE_INVOICE_STATUSES.includes(fresh.status) || principal <= 0.005) {
        throw new BadRequestException('The invoice is settled; nothing to hand over');
      }

      const settlementRows = await this.settlements.listForDocument(SettlementDocumentType.INVOICE, invoiceId, manager);
      const breakdown = this.charges.compute(dunningCase, fresh, settlementRows, today);
      const { number, numberScope } = await this.numbers.next('COL', Number(today.slice(0, 4)), manager);
      const { agencyName, agencyEmail } = this.config.getCollectionConfig();
      const collectionCase = await this.collectionCases.save(
        this.collectionCases.create({
          invoiceId,
          dunningCaseId: dunningCase.id,
          userId: fresh.userId,
          number,
          numberScope,
          provider: provider.getType(),
          externalId: null,
          status: CollectionCaseStatus.PENDING,
          currency: fresh.currency,
          principalAmount: principal,
          chargesAmount: breakdown.open,
          agencyName,
          agencyEmail,
          handedOverAt: new Date(),
          handedOverByUserId: actorUserId,
          // The case file goes to the collection agency: tenant default language, frozen on the case.
          language: this.outputLanguage?.defaultLanguage() ?? 'en',
        }),
        manager,
      );

      await this.collectionCases.addEvent(
        {
          caseId: collectionCase.id,
          type: CollectionCaseEventType.HANDOVER,
          amount: roundMoney(principal + breakdown.open),
          occurredAt: new Date(),
          createdByUserId: actorUserId,
        },
        manager,
      );
      await this.dunning.markInCollection(manager, dunningCase, collectionCase.id);

      return { collectionAgency: agencyName, created: collectionCase };
    });

    await this.auditLog.log({
      process: 'invoice.collection_handover',
      level: 'info',
      message: `Handed over to collection as ${created.number}${collectionAgency ? ` (${collectionAgency})` : ''}`,
      invoiceId,
      userId: invoice.userId,
      context: { caseId: created.id, provider: created.provider, actorUserId },
    });
    this.notifications.publish('collection_case.created', this.payload(created, invoice), invoice.userId);
    incrementCounter('forepath.decabill', 'decabill.collection.handovers', { tenant_id: getTenantIdOrDefault() });

    this.trustScore?.triggerRecomputeForUser(invoice.userId);

    const submitted = await this.submit(created, invoice);
    const dunningCase = await this.dunningCases.findByInvoiceId(invoiceId);

    if (dunningCase) {
      await this.dunning.evaluateSuspension(dunningCase);
    }

    return submitted;
  }

  /** Submits again after a failed submission. */
  async retrySubmission(caseId: string, actorUserId: string): Promise<CollectionCaseEntity> {
    const collectionCase = await this.requireCase(caseId);

    if (![CollectionCaseStatus.FAILED, CollectionCaseStatus.PENDING].includes(collectionCase.status)) {
      throw new BadRequestException('Only pending or failed cases can be submitted again');
    }

    const invoice = await this.invoicesRepository.findByIdOrThrow(collectionCase.invoiceId);

    await this.auditLog.log({
      process: 'collection_case.retry',
      level: 'info',
      message: `Submitting ${collectionCase.number} again`,
      invoiceId: invoice.id,
      userId: invoice.userId,
      context: { caseId, actorUserId },
    });

    return await this.submit(collectionCase, invoice);
  }

  /** Records money the agency collected (and the commission it kept). */
  async recordPayout(
    caseId: string,
    input: RecordPayoutInput,
    actorUserId: string | null,
  ): Promise<CollectionCaseEntity> {
    const amount = roundMoney(Number(input.amount));
    const commission = roundMoney(Number(input.commission ?? 0));
    const occurredAt = input.occurredAt ? new Date(input.occurredAt) : new Date();

    if (!Number.isFinite(amount) || amount <= 0) {
      throw new BadRequestException('The collected amount must be positive');
    }

    if (!Number.isFinite(commission) || commission < 0 || commission > amount) {
      throw new BadRequestException('The commission must be between 0 and the collected amount');
    }

    if (Number.isNaN(occurredAt.getTime()) || occurredAt.getTime() > Date.now() + 60_000) {
      throw new BadRequestException('The payout date must not be in the future');
    }

    const reference = cleanNote(input.reference)?.slice(0, 255) ?? null;
    const { invoiceId } = await this.requireCase(caseId);
    const result = await this.dataSource.transaction(async (manager) => {
      // Lock order: invoice, (dunning case via the settlement listener), collection case.
      await manager.query(`SELECT id FROM billing_invoices WHERE id = $1 FOR UPDATE`, [invoiceId]);

      const collectionCase = await this.collectionCases.lockById(caseId, manager);

      if (!collectionCase) {
        throw new NotFoundException('Collection case not found');
      }

      // Late payouts after closing are still recorded (the agency's money must not get lost).
      const wasClosed = collectionCase.status === CollectionCaseStatus.CLOSED;

      if (reference && (await this.collectionCases.findEventByRef(caseId, reference, manager))) {
        return { collectionCase, duplicate: true, settled: false };
      }

      if (occurredAt.getTime() < new Date(collectionCase.handedOverAt).getTime() - 86_400_000) {
        throw new BadRequestException('The payout date must not be before the handover');
      }

      const event = await this.collectionCases.addEvent(
        {
          caseId,
          type: CollectionCaseEventType.PAYOUT,
          amount,
          commission,
          occurredAt,
          externalRef: reference,
          note: cleanNote(input.note),
          createdByUserId: actorUserId,
        },
        manager,
      );
      const applied = await this.settlements.apply(
        {
          documentType: SettlementDocumentType.INVOICE,
          documentId: collectionCase.invoiceId,
          type: SettlementType.PAYMENT,
          amount,
          occurredAt,
          source: SettlementSource.COLLECTION,
          sourceRef: `collection:${event.id}`,
          externalId: reference,
          note: `Collection ${collectionCase.number}`,
          createdByUserId: actorUserId,
        },
        manager,
      );

      await manager.query(`UPDATE billing_collection_case_events SET settlement_id = $1 WHERE id = $2`, [
        applied.settlement.id,
        event.id,
      ]);

      if (commission > 0) {
        await this.postingPort?.onCollectionCommission?.(manager, event.id);
      }

      collectionCase.recoveredAmount = roundMoney(Number(collectionCase.recoveredAmount) + amount);
      collectionCase.commissionAmount = roundMoney(Number(collectionCase.commissionAmount) + commission);

      const settled = !wasClosed && SETTLED_INVOICE_STATUSES.includes(applied.document.status);

      if (settled) {
        collectionCase.status = CollectionCaseStatus.CLOSED;
        collectionCase.outcome = CollectionCaseOutcome.RECOVERED;
        collectionCase.closedAt = new Date();
        await this.collectionCases.addEvent(
          {
            caseId,
            type: CollectionCaseEventType.CLOSED,
            occurredAt: new Date(),
            note: 'Recovered in full',
            createdByUserId: actorUserId,
          },
          manager,
        );
      }

      await this.collectionCases.save(collectionCase, manager);

      return { collectionCase, duplicate: false, settled };
    });

    if (result.duplicate) {
      return result.collectionCase;
    }

    const invoice = await this.invoicesRepository.findByIdOrThrow(result.collectionCase.invoiceId);

    await this.auditLog.log({
      process: 'collection_case.payout',
      level: 'info',
      message: `Payout recorded for ${result.collectionCase.number}`,
      invoiceId: invoice.id,
      userId: invoice.userId,
      context: { caseId, amount, commission, reference, actorUserId },
    });
    this.notifications.publish(
      'collection_case.payout_recorded',
      { ...this.payload(result.collectionCase, invoice), amount, commission },
      invoice.userId,
    );

    if (result.settled) {
      await this.afterClosed(result.collectionCase, invoice, null);
    }

    return result.collectionCase;
  }

  /**
   * Closes a case. `uncollectible` / `partially_recovered` write the remaining balance off; `withdrawn` withdraws the
   * case (at the provider when supported) and pauses dunning while the invoice stays open; `recovered` requires a
   * settled invoice.
   */
  async close(caseId: string, input: CloseCollectionInput, actorUserId: string | null): Promise<CollectionCaseEntity> {
    const note = cleanNote(input.note);
    const existing = await this.requireCase(caseId);

    if (existing.status === CollectionCaseStatus.CLOSED) {
      throw new BadRequestException('The collection case is already closed');
    }

    if (input.outcome === CollectionCaseOutcome.WITHDRAWN && existing.externalId) {
      const provider = this.providers.findProvider(existing.provider);

      try {
        await provider?.withdrawCase?.(existing.externalId, note);
      } catch (error) {
        throw new BadRequestException(`The provider could not withdraw the case: ${(error as Error).message}`);
      }
    }

    let wroteOff = false;
    const closed = await this.dataSource.transaction(async (manager) => {
      await manager.query(`SELECT id FROM billing_invoices WHERE id = $1 FOR UPDATE`, [existing.invoiceId]);

      const collectionCase = await this.collectionCases.lockById(caseId, manager);

      if (!collectionCase || collectionCase.status === CollectionCaseStatus.CLOSED) {
        throw new BadRequestException('The collection case is already closed');
      }

      const invoice = await manager
        .getRepository(InvoiceEntity)
        .findOneOrFail({ where: { id: collectionCase.invoiceId } });
      const open = OPEN_OVERDUE_INVOICE_STATUSES.includes(invoice.status) && Number(invoice.balanceDue) > 0.005;
      let outcome = input.outcome;

      if (outcome === CollectionCaseOutcome.RECOVERED && open) {
        throw new BadRequestException('The invoice is still open; record the payouts first or choose another outcome');
      }

      if (
        !open &&
        (outcome === CollectionCaseOutcome.UNCOLLECTIBLE || outcome === CollectionCaseOutcome.PARTIALLY_RECOVERED)
      ) {
        // Settled meanwhile (payouts or a direct payment): nothing is left to write off.
        outcome = CollectionCaseOutcome.RECOVERED;
      } else if (
        outcome === CollectionCaseOutcome.UNCOLLECTIBLE ||
        outcome === CollectionCaseOutcome.PARTIALLY_RECOVERED
      ) {
        outcome =
          Number(collectionCase.recoveredAmount) > 0.005
            ? CollectionCaseOutcome.PARTIALLY_RECOVERED
            : CollectionCaseOutcome.UNCOLLECTIBLE;

        if (open) {
          wroteOff = true;
          await this.settlements.apply(
            {
              documentType: SettlementDocumentType.INVOICE,
              documentId: invoice.id,
              type: SettlementType.WRITE_OFF,
              amount: roundMoney(Number(invoice.balanceDue)),
              occurredAt: new Date(),
              source: SettlementSource.COLLECTION,
              sourceRef: `collection-close:${collectionCase.id}`,
              note: note ?? `Uncollectible (${collectionCase.number})`,
              createdByUserId: actorUserId,
            },
            manager,
          );
        }
      }

      collectionCase.status = CollectionCaseStatus.CLOSED;
      collectionCase.outcome = outcome;
      collectionCase.statusReason = note;
      collectionCase.closedAt = new Date();
      await this.collectionCases.save(collectionCase, manager);
      await this.collectionCases.addEvent(
        {
          caseId,
          type: CollectionCaseEventType.CLOSED,
          occurredAt: new Date(),
          note: note ?? outcome,
          createdByUserId: actorUserId,
        },
        manager,
      );

      return collectionCase;
    });
    const invoice = await this.invoicesRepository.findByIdOrThrow(closed.invoiceId);

    if (wroteOff) {
      this.invoiceEvents.publishInvoice('invoice.written_off', invoice);
    }

    await this.afterClosed(closed, invoice, note);

    return closed;
  }

  /** Adds a note / status update to the case history. */
  async addNote(caseId: string, note: string, actorUserId: string): Promise<CollectionCaseEntity> {
    const collectionCase = await this.requireCase(caseId);
    const cleaned = cleanNote(note);

    if (!cleaned) {
      throw new BadRequestException('A note is required');
    }

    await this.collectionCases.addEvent({
      caseId,
      type: CollectionCaseEventType.NOTE,
      occurredAt: new Date(),
      note: cleaned,
      createdByUserId: actorUserId,
    });

    return collectionCase;
  }

  async requireCase(caseId: string): Promise<CollectionCaseEntity> {
    const collectionCase = await this.collectionCases.findById(caseId);

    if (!collectionCase) {
      throw new NotFoundException('Collection case not found');
    }

    return collectionCase;
  }

  async caseFile(caseId: string, kind: 'pdf' | 'json'): Promise<{ fileName: string; content: Buffer }> {
    const collectionCase = await this.requireCase(caseId);
    const key = kind === 'pdf' ? collectionCase.caseFileStorageKey : collectionCase.caseDataStorageKey;

    if (!key) {
      throw new NotFoundException('The case file has not been created yet');
    }

    return { fileName: `${collectionCase.number}.${kind}`, content: await this.documents.readCollectionFile(key) };
  }

  /**
   * Provider webhooks (`/api/webhooks/collection/{type}`): resolves the case (and its tenant) from the provider's case
   * id, verifies the signature with that tenant's secret, then applies payouts / status changes / closings once.
   */
  async handleWebhook(
    providerType: string,
    rawBody: string,
    headers: Record<string, string | string[] | undefined>,
  ): Promise<'applied' | 'ignored'> {
    const provider = this.providers.findProvider(providerType);

    if (!provider?.extractWebhookCaseId || !provider.verifyWebhookSignature || !provider.parseWebhookEvents) {
      throw new NotFoundException('Unknown collection provider');
    }

    const externalId = provider.extractWebhookCaseId(rawBody);
    const candidates = externalId
      ? await this.collectionCases.findAllByProviderExternalId(provider.getType(), externalId)
      : [];

    if (candidates.length === 0) {
      return 'ignored';
    }

    const header = headers[provider.getWebhookSignatureHeader?.() ?? 'x-signature'];
    const signature = Array.isArray(header) ? header[0] : header;
    // External ids are unique per tenant only: the case is the one whose tenant's secret verifies the signature.
    const collectionCase = candidates.find((candidate) =>
      runWithTenantId(candidate.tenantId, () => provider.verifyWebhookSignature!(rawBody, signature)),
    );

    if (!collectionCase) {
      throw new UnauthorizedException('Invalid webhook signature');
    }

    return await runWithTenantId(collectionCase.tenantId, async () => {
      let applied = false;

      for (const event of provider.parseWebhookEvents!(rawBody)) {
        if (event.externalCaseId !== collectionCase.externalId) {
          continue;
        }

        applied = (await this.applyProviderEvent(collectionCase.id, event)) || applied;
      }

      return applied ? 'applied' : 'ignored';
    });
  }

  private async applyProviderEvent(caseId: string, event: CollectionProviderEvent): Promise<boolean> {
    const collectionCase = await this.requireCase(caseId);

    if (await this.collectionCases.findEventByRef(caseId, `provider:${event.eventId}`)) {
      return false;
    }

    switch (event.type) {
      case 'payout':
        await this.recordPayout(
          caseId,
          {
            amount: event.amount ?? 0,
            commission: event.commission ?? 0,
            occurredAt: event.occurredAt.toISOString(),
            reference: `provider:${event.eventId}`,
          },
          null,
        );

        return true;
      case 'closed':
        if (collectionCase.status !== CollectionCaseStatus.CLOSED && event.outcome) {
          // Close first: when closing fails, the provider's retry must not be taken for a duplicate.
          await this.close(caseId, { outcome: event.outcome, note: event.reason ?? null }, null);
          await this.collectionCases.addEvent({
            caseId,
            type: CollectionCaseEventType.STATUS,
            occurredAt: event.occurredAt,
            externalRef: `provider:${event.eventId}`,
            note: cleanNote(event.reason),
          });
        }

        return true;
      default:
        await this.collectionCases.addEvent({
          caseId,
          type: CollectionCaseEventType.STATUS,
          occurredAt: event.occurredAt,
          externalRef: `provider:${event.eventId}`,
          note: cleanNote(event.reason),
        });
        collectionCase.statusReason = cleanNote(event.reason);
        await this.collectionCases.save(collectionCase);

        return true;
    }
  }

  private async submit(collectionCase: CollectionCaseEntity, invoice: InvoiceEntity): Promise<CollectionCaseEntity> {
    const provider = this.providers.findProvider(collectionCase.provider);
    const previousExternalId = collectionCase.externalId;

    try {
      if (!provider) {
        throw new CollectionProviderError(`Collection provider '${collectionCase.provider}' is not registered`, false);
      }

      const dunningCase = collectionCase.dunningCaseId
        ? await this.dunningCases.findById(collectionCase.dunningCaseId)
        : null;
      const notices = dunningCase ? await this.notices.findByCaseId(dunningCase.id) : [];

      for (const notice of notices) {
        if (!notice.pdfStorageKey) {
          await this.dunning.ensurePdf(notice).catch(() => undefined);
        }
      }

      const file = await this.documents.buildCaseFile({
        collectionCase,
        invoice,
        dunningCase,
        notices: dunningCase ? await this.notices.findByCaseId(dunningCase.id) : [],
        settlements: await this.settlements.listForDocument(SettlementDocumentType.INVOICE, invoice.id),
      });

      collectionCase.caseFileStorageKey = file.pdfKey;
      collectionCase.caseDataStorageKey = file.jsonKey;
      await this.collectionCases.save(collectionCase);

      const result = await provider.submitCase({
        caseId: collectionCase.id,
        caseNumber: collectionCase.number,
        data: file.data,
        caseFile: {
          pdf: file.pdf,
          pdfStorageKey: file.pdfKey,
          json: Buffer.from(JSON.stringify(file.data)),
          jsonStorageKey: file.jsonKey,
        },
        idempotencyKey: `collection:${collectionCase.id}`,
      });

      collectionCase.status = CollectionCaseStatus.SUBMITTED;
      collectionCase.externalId = result.externalId ?? collectionCase.externalId;
      collectionCase.agencyName = result.agencyName ?? collectionCase.agencyName;
      collectionCase.statusReason = null;

      if (result.sentTo) {
        collectionCase.sentToAgencyAt = new Date();
        collectionCase.agencyEmail = result.sentTo;
      }

      await this.collectionCases.save(collectionCase);
      await this.collectionCases.addEvent({
        caseId: collectionCase.id,
        type: result.sentTo ? CollectionCaseEventType.CASE_FILE_SENT : CollectionCaseEventType.SUBMITTED,
        occurredAt: new Date(),
        note: result.sentTo ? `Case file emailed to ${result.sentTo}` : 'Case file created',
      });
      this.notifications.publish('collection_case.submitted', this.payload(collectionCase, invoice), invoice.userId);
    } catch (error) {
      const message = (error as Error).message.slice(0, 450);

      this.logger.warn(`Collection case ${collectionCase.number} submission failed: ${message}`);
      collectionCase.status = CollectionCaseStatus.FAILED;
      collectionCase.statusReason = message;
      collectionCase.externalId = previousExternalId;
      await this.collectionCases.save(collectionCase);
      await this.collectionCases.addEvent({
        caseId: collectionCase.id,
        type: CollectionCaseEventType.SUBMISSION_FAILED,
        occurredAt: new Date(),
        note: message,
      });
      await this.auditLog.log({
        process: 'collection_case.submit',
        level: 'warn',
        message: `Submitting ${collectionCase.number} failed: ${message}`,
        invoiceId: invoice.id,
        userId: invoice.userId,
        context: { caseId: collectionCase.id, provider: collectionCase.provider },
      });
      this.notifications.publish(
        'collection_case.failed',
        { ...this.payload(collectionCase, invoice), reason: message },
        invoice.userId,
      );
    }

    return collectionCase;
  }

  private async afterClosed(collectionCase: CollectionCaseEntity, invoice: InvoiceEntity, note: string | null) {
    await this.auditLog.log({
      process: 'collection_case.close',
      level: 'info',
      message: `Collection case ${collectionCase.number} closed (${collectionCase.outcome})`,
      invoiceId: invoice.id,
      userId: invoice.userId,
      context: { caseId: collectionCase.id, outcome: collectionCase.outcome, note },
    });
    this.notifications.publish('collection_case.closed', this.payload(collectionCase, invoice), invoice.userId);

    const dunningCase = collectionCase.dunningCaseId
      ? await this.dunningCases.findById(collectionCase.dunningCaseId)
      : null;

    if (dunningCase && dunningCase.status === DunningStatus.IN_COLLECTION) {
      await this.dunning.afterCollectionClosed(dunningCase, invoice, note);
    }
  }

  payload(collectionCase: CollectionCaseEntity, invoice?: InvoiceEntity): Record<string, unknown> {
    return {
      caseId: collectionCase.id,
      caseNumber: collectionCase.number,
      invoiceId: collectionCase.invoiceId,
      invoiceNumber: invoice?.invoiceNumber ?? null,
      provider: collectionCase.provider,
      status: collectionCase.status,
      outcome: collectionCase.outcome,
      currency: collectionCase.currency,
      principalAmount: collectionCase.principalAmount,
      chargesAmount: collectionCase.chargesAmount,
      recoveredAmount: collectionCase.recoveredAmount,
      commissionAmount: collectionCase.commissionAmount,
      handedOverAt: collectionCase.handedOverAt,
      closedAt: collectionCase.closedAt,
    };
  }
}
