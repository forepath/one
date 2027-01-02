import { Injectable, inject } from '@angular/core';
import type { SpooledDeliveryChannel } from '@decabill/output-api';
import { Store } from '@ngrx/store';
import { take } from 'rxjs';

import type {
  CreateManualInvoiceDto,
  IssueManualInvoiceDto,
  MarkInvoicePaymentStatusDto,
  RecordInvoiceSettlementDto,
  UpdateManualInvoiceDto,
  VoidInvoiceDto,
} from '../../types/billing.types';
import type { MarkDocumentSentDto } from '../../types/spooler.types';

import {
  adminInvoiceManagerMarkPaid,
  adminInvoiceManagerMarkUnpaid,
  adminInvoiceManagerRefund,
  adminInvoiceManagerSend,
  adminInvoiceManagerSendCreditNote,
  adminInvoiceManagerMarkSent,
  adminInvoiceManagerVoid,
  adminInvoiceManagerWriteOff,
  createManualInvoice,
  deleteManualInvoice,
  issueManualInvoice,
  loadAdminInvoiceManager,
  loadAdminInvoiceSettlements,
  updateManualInvoice,
  clearAdminInvoiceManagerMutationError,
} from './admin-invoice-manager.actions';
import {
  selectAdminInvoiceManagerActionLoading,
  selectAdminInvoiceManagerCreating,
  selectAdminInvoiceManagerDeleting,
  selectAdminInvoiceManagerError,
  selectAdminInvoiceManagerMutationError,
  selectAdminInvoiceManagerInvoices,
  selectAdminInvoiceManagerIssuing,
  selectAdminInvoiceManagerLoading,
  selectAdminInvoiceManagerPage,
  selectAdminInvoiceManagerPageSize,
  selectAdminInvoiceManagerSettlements,
  selectAdminInvoiceManagerSettlementsInvoiceId,
  selectAdminInvoiceManagerSettlementsLoading,
  selectAdminInvoiceManagerState,
  selectAdminInvoiceManagerTotal,
  selectAdminInvoiceManagerUpdating,
} from './admin-invoice-manager.selectors';

@Injectable()
export class AdminInvoiceManagerFacade {
  private readonly store = inject(Store);

  readonly invoices$ = this.store.select(selectAdminInvoiceManagerInvoices);
  readonly loading$ = this.store.select(selectAdminInvoiceManagerLoading);
  readonly creating$ = this.store.select(selectAdminInvoiceManagerCreating);
  readonly updating$ = this.store.select(selectAdminInvoiceManagerUpdating);
  readonly issuing$ = this.store.select(selectAdminInvoiceManagerIssuing);
  readonly deleting$ = this.store.select(selectAdminInvoiceManagerDeleting);
  readonly actionLoading$ = this.store.select(selectAdminInvoiceManagerActionLoading);
  readonly error$ = this.store.select(selectAdminInvoiceManagerError);
  readonly mutationError$ = this.store.select(selectAdminInvoiceManagerMutationError);
  readonly total$ = this.store.select(selectAdminInvoiceManagerTotal);
  readonly page$ = this.store.select(selectAdminInvoiceManagerPage);
  readonly pageSize$ = this.store.select(selectAdminInvoiceManagerPageSize);
  readonly settlements$ = this.store.select(selectAdminInvoiceManagerSettlements);
  readonly settlementsInvoiceId$ = this.store.select(selectAdminInvoiceManagerSettlementsInvoiceId);
  readonly settlementsLoading$ = this.store.select(selectAdminInvoiceManagerSettlementsLoading);

  /** Loads page 1 (or the given page) of the filtered list; the page replaces the current rows. */
  loadInvoices(params?: { search?: string; userId?: string; page?: number; pageSize?: number }): void {
    this.store.dispatch(loadAdminInvoiceManager(params ?? {}));
  }

  /** Loads another page of the current filter (replace-page). */
  loadPage(page: number, pageSize?: number): void {
    this.store
      .select(selectAdminInvoiceManagerState)
      .pipe(take(1))
      .subscribe((state) =>
        this.store.dispatch(
          loadAdminInvoiceManager({
            search: state.search ?? undefined,
            userId: state.userId ?? undefined,
            page,
            pageSize: pageSize ?? state.pageSize,
          }),
        ),
      );
  }

  createManualInvoice(dto: CreateManualInvoiceDto): void {
    this.store.dispatch(createManualInvoice({ dto }));
  }

  updateManualInvoice(invoiceRefId: string, dto: UpdateManualInvoiceDto): void {
    this.store.dispatch(updateManualInvoice({ invoiceRefId, dto }));
  }

  /** Issues a draft; with `sendLetter` the invoice is not emailed but sent as a letter afterwards. */
  issueManualInvoice(invoiceRefId: string, dto?: IssueManualInvoiceDto, sendLetter = false): void {
    this.store.dispatch(issueManualInvoice({ invoiceRefId, dto, ...(sendLetter ? { sendLetter } : {}) }));
  }

  deleteManualInvoice(invoiceRefId: string): void {
    this.store.dispatch(deleteManualInvoice({ invoiceRefId }));
  }

  /** Voids an invoice; with `sendLetter` the credit note is not emailed but sent as a letter afterwards. */
  voidInvoice(invoiceRefId: string, dto?: VoidInvoiceDto, sendLetter = false): void {
    this.store.dispatch(
      adminInvoiceManagerVoid({ invoiceRefId, ...(dto ? { dto } : {}), ...(sendLetter ? { sendLetter } : {}) }),
    );
  }

  /** Sends an invoice that was issued without notification (email by default, or a letter); spooled. */
  sendInvoice(invoiceRefId: string, channel: SpooledDeliveryChannel = 'email'): void {
    this.store.dispatch(adminInvoiceManagerSend({ invoiceRefId, channel }));
  }

  /** Sends the credit note of an invoice that was voided without notification (email or letter); spooled. */
  sendCreditNote(invoiceRefId: string, channel: SpooledDeliveryChannel = 'email'): void {
    this.store.dispatch(adminInvoiceManagerSendCreditNote({ invoiceRefId, channel }));
  }

  /** Records that the invoice (or its credit note) was sent outside Decabill. */
  markSent(invoiceRefId: string, options: { creditNote?: boolean; dto?: MarkDocumentSentDto } = {}): void {
    this.store.dispatch(adminInvoiceManagerMarkSent({ invoiceRefId, ...options }));
  }

  markPaid(invoiceRefId: string, dto?: MarkInvoicePaymentStatusDto): void {
    this.store.dispatch(adminInvoiceManagerMarkPaid({ invoiceRefId, dto }));
  }

  markUnpaid(invoiceRefId: string, dto?: MarkInvoicePaymentStatusDto): void {
    this.store.dispatch(adminInvoiceManagerMarkUnpaid({ invoiceRefId, dto }));
  }

  writeOff(invoiceRefId: string, dto?: RecordInvoiceSettlementDto): void {
    this.store.dispatch(adminInvoiceManagerWriteOff({ invoiceRefId, dto }));
  }

  refund(invoiceRefId: string, dto?: RecordInvoiceSettlementDto): void {
    this.store.dispatch(adminInvoiceManagerRefund({ invoiceRefId, dto }));
  }

  loadSettlements(invoiceRefId: string): void {
    this.store.dispatch(loadAdminInvoiceSettlements({ invoiceRefId }));
  }

  /** Clears the last mutation failure (call when a dialog that starts a mutation opens). */
  clearMutationError(): void {
    this.store.dispatch(clearAdminInvoiceManagerMutationError());
  }
}
