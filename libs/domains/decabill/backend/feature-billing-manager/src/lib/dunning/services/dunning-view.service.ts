import { Injectable, NotFoundException } from '@nestjs/common';

import { OPEN_OVERDUE_INVOICE_STATUSES } from '../../constants/invoice-status.constants';
import type { InvoiceEntity } from '../../entities/invoice.entity';
import { CustomerProfilesRepository } from '../../repositories/customer-profiles.repository';
import { InvoicesRepository } from '../../repositories/invoices.repository';
import { resolveCustomerNamesByUserId } from '../../utils/customer-display-name.util';
import { roundMoney } from '../../utils/settlement-state.util';
import { CollectionCaseStatus } from '../constants/collection.constants';
import { DunningStatus } from '../constants/dunning.constants';
import type {
  CollectionCaseListQueryDto,
  CollectionCaseResponseDto,
  DunningCaseListItemDto,
  DunningCaseListQueryDto,
  DunningNoticeResponseDto,
  InvoiceDunningResponseDto,
} from '../dto/dunning.dto';
import type { CollectionCaseEventEntity } from '../entities/collection-case-event.entity';
import type { CollectionCaseEntity } from '../entities/collection-case.entity';
import type { DunningNoticeEntity } from '../entities/dunning-notice.entity';
import {
  CollectionCasesRepository,
  DunningCasesRepository,
  DunningNoticesRepository,
} from '../repositories/dunning.repositories';

import { DunningLevelsService } from './dunning-levels.service';
import { todayIso } from './dunning-today.util';
import { DunningService } from './dunning.service';

function iso(value: Date | string | null | undefined): string | null {
  return value ? new Date(value).toISOString() : null;
}

/** Read models of dunning and collection for the admin console, the customer console and the API. */
@Injectable()
export class DunningViewService {
  constructor(
    private readonly dunning: DunningService,
    private readonly levels: DunningLevelsService,
    private readonly cases: DunningCasesRepository,
    private readonly notices: DunningNoticesRepository,
    private readonly collectionCases: CollectionCasesRepository,
    private readonly invoicesRepository: InvoicesRepository,
    private readonly customerProfilesRepository: CustomerProfilesRepository,
  ) {}

  /** Customer view of one of their invoices (ownership enforced). */
  async customerInvoiceView(invoiceId: string, userId: string): Promise<InvoiceDunningResponseDto> {
    const invoice = await this.invoicesRepository.findByIdForUser(invoiceId, userId);

    if (!invoice) {
      throw new NotFoundException('Invoice not found');
    }

    return await this.invoiceView(invoice, false);
  }

  async adminInvoiceView(invoiceId: string): Promise<InvoiceDunningResponseDto> {
    return await this.invoiceView(await this.invoicesRepository.findByIdOrThrow(invoiceId), true);
  }

  async invoiceView(invoice: InvoiceEntity, admin: boolean): Promise<InvoiceDunningResponseDto> {
    const dunningCase = await this.cases.findByInvoiceId(invoice.id);
    const principal = Math.max(0, roundMoney(Number(invoice.balanceDue)));
    const levels = await this.levels.getLevels();

    if (!dunningCase) {
      return {
        invoiceId: invoice.id,
        invoiceNumber: invoice.invoiceNumber ?? null,
        status: null,
        level: 0,
        currency: invoice.currency,
        principalDue: principal,
        charges: { interest: 0, fees: 0, collected: 0, waived: 0, open: 0 },
        amountDue: principal,
        defaultSince: null,
        notices: [],
        collection: null,
        ...(admin
          ? {
              actions: {
                canIssueNotice: false,
                canPause: false,
                canResume: false,
                canWaive: false,
                canHandOver: false,
              },
            }
          : {}),
      };
    }

    const breakdown = await this.dunning.currentCharges(dunningCase, invoice);
    const notices = await this.notices.findByCaseId(dunningCase.id);
    const collection = dunningCase.collectionCaseId
      ? await this.collectionCases.findById(dunningCase.collectionCaseId)
      : null;
    const open = OPEN_OVERDUE_INVOICE_STATUSES.includes(invoice.status) && principal > 0.005;
    const chargesOpen = dunningCase.status === DunningStatus.CLOSED ? 0 : breakdown.open;
    const last = notices[notices.length - 1];
    const today = todayIso();
    const base: InvoiceDunningResponseDto = {
      invoiceId: invoice.id,
      invoiceNumber: invoice.invoiceNumber ?? null,
      status: dunningCase.status,
      level: dunningCase.level,
      currency: invoice.currency,
      principalDue: principal,
      charges: {
        interest: breakdown.interest,
        fees: Number(dunningCase.feesTotal),
        collected: Number(dunningCase.chargesCollected),
        waived: Number(dunningCase.chargesWaived),
        open: chargesOpen,
      },
      amountDue: open ? roundMoney(principal + chargesOpen) : principal,
      defaultSince: dunningCase.defaultSince,
      notices: notices.map((notice) => this.noticeResponse(notice, admin && open)),
      collection: collection
        ? {
            caseNumber: collection.number,
            status: collection.status,
            outcome: collection.outcome,
            agencyName: collection.agencyName,
            handedOverAt: new Date(collection.handedOverAt).toISOString(),
          }
        : null,
    };

    if (!admin) {
      return base;
    }

    const profile = await this.customerProfilesRepository.findByUserId(invoice.userId);
    const active = dunningCase.status === DunningStatus.ACTIVE;

    return {
      ...base,
      caseId: dunningCase.id,
      nextActionOn: dunningCase.nextActionOn,
      nextStep: this.nextStep(dunningCase.status, dunningCase.level, levels.length),
      pausedUntil: dunningCase.pausedUntil,
      pauseReason: dunningCase.pauseReason,
      interestRule: dunningCase.interestRule,
      customerType: dunningCase.customerType,
      chargesWaivedAt: iso(dunningCase.chargesWaivedAt),
      servicesSuspendedAt: iso(dunningCase.servicesSuspendedAt),
      collectionCaseId: dunningCase.collectionCaseId,
      customerDunningBlocked: profile?.dunningBlocked ?? false,
      actions: {
        canIssueNotice: active && open && dunningCase.level < levels.length,
        canPause: active,
        canResume: dunningCase.status === DunningStatus.PAUSED,
        canWaive: dunningCase.status !== DunningStatus.CLOSED && !dunningCase.chargesWaivedAt,
        canHandOver: (active || dunningCase.status === DunningStatus.PAUSED) && open && !!last && last.deadline < today,
      },
    };
  }

  async listCases(query: DunningCaseListQueryDto): Promise<{
    items: DunningCaseListItemDto[];
    total: number;
    limit: number;
    offset: number;
    counts: Record<string, number>;
  }> {
    const limit = query.limit ?? 25;
    const offset = query.offset ?? 0;
    const today = todayIso();
    const view = query.view ?? 'due';
    const statuses =
      view === 'due' || view === 'active'
        ? [DunningStatus.ACTIVE]
        : view === 'all'
          ? undefined
          : [view as DunningStatus];
    const { items, total } = await this.cases.findPage({
      statuses,
      dueOnly: view === 'due',
      today,
      limit,
      offset,
      userId: query.userId,
      search: query.search,
    });
    const levels = await this.levels.getLevels();
    const names = await resolveCustomerNamesByUserId(
      this.customerProfilesRepository,
      items.map((item) => item.userId),
    );

    return {
      items: items.map((item) => ({
        caseId: item.id,
        invoiceId: item.invoiceId,
        invoiceNumber: item.invoice?.invoiceNumber ?? null,
        userId: item.userId,
        customerName: names.get(item.userId) ?? null,
        status: item.status,
        level: item.level,
        levelCount: levels.length,
        nextActionOn: item.nextActionOn,
        nextStep: this.nextStep(item.status, item.level, levels.length),
        due: item.status === DunningStatus.ACTIVE && !!item.nextActionOn && item.nextActionOn <= today,
        dueDate: item.invoice?.dueDate ? String(item.invoice.dueDate).slice(0, 10) : null,
        currency: item.currency,
        principalDue: Math.max(0, roundMoney(Number(item.invoice?.balanceDue ?? 0))),
        chargesOpen:
          item.status === DunningStatus.CLOSED || item.chargesWaivedAt
            ? 0
            : Math.max(
                0,
                roundMoney(
                  Number(item.interestAccrued) +
                    Number(item.feesTotal) -
                    Number(item.chargesCollected) -
                    Number(item.chargesWaived),
                ),
              ),
        pausedUntil: item.pausedUntil,
        collectionCaseId: item.collectionCaseId,
        updatedAt: new Date(item.updatedAt).toISOString(),
      })),
      total,
      limit,
      offset,
      counts: await this.cases.countByStatus(today),
    };
  }

  async listCollectionCases(query: CollectionCaseListQueryDto): Promise<{
    items: CollectionCaseResponseDto[];
    total: number;
    limit: number;
    offset: number;
    counts: Record<string, number>;
  }> {
    const limit = query.limit ?? 25;
    const offset = query.offset ?? 0;
    const view = query.view ?? 'open';
    const statuses =
      view === 'all'
        ? undefined
        : view === 'open'
          ? [CollectionCaseStatus.PENDING, CollectionCaseStatus.SUBMITTED, CollectionCaseStatus.FAILED]
          : [view as CollectionCaseStatus];
    const { items, total } = await this.collectionCases.findPage({
      statuses,
      limit,
      offset,
      search: query.search,
      userId: query.userId,
    });

    return {
      items: await this.collectionResponses(items),
      total,
      limit,
      offset,
      counts: await this.collectionCases.countByStatus(),
    };
  }

  async collectionCaseDetail(caseId: string): Promise<CollectionCaseResponseDto> {
    const collectionCase = await this.collectionCases.findById(caseId);

    if (!collectionCase) {
      throw new NotFoundException('Collection case not found');
    }

    const [response] = await this.collectionResponses([collectionCase]);

    return { ...response, events: (await this.collectionCases.listEvents(caseId)).map((e) => this.eventResponse(e)) };
  }

  async collectionResponses(items: CollectionCaseEntity[]): Promise<CollectionCaseResponseDto[]> {
    const names = await resolveCustomerNamesByUserId(
      this.customerProfilesRepository,
      items.map((item) => item.userId),
    );
    const invoiceNumbers = new Map<string, string | null>();

    for (const item of items) {
      if (!invoiceNumbers.has(item.invoiceId)) {
        invoiceNumbers.set(
          item.invoiceId,
          (await this.invoicesRepository.findById(item.invoiceId))?.invoiceNumber ?? null,
        );
      }
    }

    return items.map((item) => ({
      id: item.id,
      number: item.number,
      invoiceId: item.invoiceId,
      invoiceNumber: invoiceNumbers.get(item.invoiceId) ?? null,
      userId: item.userId,
      customerName: names.get(item.userId) ?? null,
      provider: item.provider,
      externalId: item.externalId,
      status: item.status,
      outcome: item.outcome,
      statusReason: item.statusReason,
      currency: item.currency,
      principalAmount: Number(item.principalAmount),
      chargesAmount: Number(item.chargesAmount),
      recoveredAmount: Number(item.recoveredAmount),
      commissionAmount: Number(item.commissionAmount),
      agencyName: item.agencyName,
      agencyEmail: item.agencyEmail,
      sentToAgencyAt: iso(item.sentToAgencyAt),
      handedOverAt: new Date(item.handedOverAt).toISOString(),
      closedAt: iso(item.closedAt),
      hasCaseFile: !!item.caseFileStorageKey,
    }));
  }

  private eventResponse(event: CollectionCaseEventEntity) {
    return {
      id: event.id,
      type: event.type,
      amount: event.amount,
      commission: event.commission,
      occurredAt: new Date(event.occurredAt).toISOString(),
      note: event.note,
      externalRef: event.externalRef,
    };
  }

  noticeResponse(notice: DunningNoticeEntity, canSend: boolean): DunningNoticeResponseDto {
    return {
      id: notice.id,
      number: notice.number,
      level: notice.level,
      levelName: notice.levelName,
      noticeDate: notice.noticeDate,
      deadline: notice.deadline,
      currency: notice.currency,
      principalDue: Number(notice.principalDue),
      interestAmount: Number(notice.interestAmount),
      feesAmount: Number(notice.feesAmount),
      flatFeeAmount: Number(notice.flatFeeAmount),
      chargesOpen: Number(notice.chargesOpen),
      totalDue: Number(notice.totalDue),
      sentAt: iso(notice.sentAt),
      sentVia: notice.sentVia,
      ...(canSend ? { canSend: !notice.sentAt } : {}),
    };
  }

  private nextStep(status: DunningStatus, level: number, levelCount: number): 'notice' | 'handover' | null {
    if (status !== DunningStatus.ACTIVE) {
      return null;
    }

    return level < levelCount ? 'notice' : 'handover';
  }
}
