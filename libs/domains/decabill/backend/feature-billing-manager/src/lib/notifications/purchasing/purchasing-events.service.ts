import { NOTIFICATIONS_API, type NotificationsApi } from '@decabill/notifications-api';
import { Injectable, Inject } from '@nestjs/common';

import type { SettlementNotificationContext } from '../types/event-context.types';
import { toSettlementContextPayload } from '../utils/event-values.utils';

import { supplierInvoiceReferencePayload } from './purchasing-event-payloads';
import type { SupplierInvoiceReferencePayload } from './purchasing-events.types';

@Injectable()
export class PurchasingEventsService {
  constructor(@Inject(NOTIFICATIONS_API) private readonly events: NotificationsApi) {}

  publishSupplierProfileCreated(payload: { profileId: string; supplierNumber: string }): void {
    this.events.publish('supplier_profile.created', payload);
  }

  publishSupplierProfileUpdated(payload: { profileId: string; supplierNumber: string }): void {
    this.events.publish('supplier_profile.updated', payload);
  }

  publishSupplierProfileDeleted(payload: { profileId: string; supplierNumber: string }): void {
    this.events.publish('supplier_profile.deleted', payload);
  }

  publishSupplierProfileCustomDataAdded(payload: { profileId: string; key: string }): void {
    this.events.publish('supplier_profile.custom_data_added', payload);
  }

  publishSupplierProfileCustomDataUpdated(payload: { profileId: string; key: string }): void {
    this.events.publish('supplier_profile.custom_data_updated', payload);
  }

  publishSupplierProfileCustomDataDeleted(payload: { profileId: string; key: string }): void {
    this.events.publish('supplier_profile.custom_data_deleted', payload);
  }

  publishSupplierInvoiceCreated(
    payload: { invoiceId: string; supplierId: string } & SupplierInvoiceReferencePayload,
  ): void {
    this.events.publish('supplier_invoice.created', { ...payload, ...supplierInvoiceReferencePayload(payload) });
  }

  publishSupplierInvoiceIssued(
    payload: { invoiceId: string; supplierId: string; invoiceNumber?: string } & SupplierInvoiceReferencePayload,
  ): void {
    this.events.publish('supplier_invoice.issued', { ...payload, ...supplierInvoiceReferencePayload(payload) });
  }

  publishSupplierInvoiceVoided(payload: { invoiceId: string; supplierId: string; invoiceNumber?: string }): void {
    this.events.publish('supplier_invoice.voided', payload);
  }

  publishSupplierInvoicePaid(
    payload: { invoiceId: string; supplierId: string },
    context?: SettlementNotificationContext,
  ): void {
    this.events.publish('supplier_invoice.marked_paid', {
      invoiceId: payload.invoiceId,
      supplierId: payload.supplierId,
      ...(context ? toSettlementContextPayload(context) : {}),
    });
  }

  publishSupplierInvoiceUnpaid(
    payload: { invoiceId: string; supplierId: string },
    context?: SettlementNotificationContext,
  ): void {
    this.events.publish('supplier_invoice.marked_unpaid', {
      invoiceId: payload.invoiceId,
      supplierId: payload.supplierId,
      ...(context ? toSettlementContextPayload(context) : {}),
    });
  }

  publishSupplierInvoiceDocumentUploaded(payload: { invoiceId: string; supplierId?: string }): void {
    this.events.publish('supplier_invoice.document_uploaded', {
      invoiceId: payload.invoiceId,
      supplierId: payload.supplierId ?? null,
    });
  }

  publishSupplierInvoiceDraft(
    type: 'supplier_invoice.updated' | 'supplier_invoice.deleted',
    payload: { invoiceId: string; supplierId: string } & SupplierInvoiceReferencePayload,
  ): void {
    this.events.publish(type, {
      invoiceId: payload.invoiceId,
      supplierId: payload.supplierId,
      ...(type === 'supplier_invoice.updated' ? supplierInvoiceReferencePayload(payload) : {}),
    });
  }
}
