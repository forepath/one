import { DELIVERABLE_DOCUMENTS, DeliverableDocumentType, SPOOL_KINDS, SpoolJobKind } from '@decabill/output-api';
import { CAPABILITIES } from '@decabill/platform-api';
import { defineDecabillArea } from '@forepath/decabill/backend/util-contributor-host';
import { SETTING_GUARD } from '@forepath/settings-api';

import { AccountingExportSpool } from '../accounting/contributions/accounting-export.spool';
import { AccountingImportFileSpool } from '../accounting/contributions/accounting-import-file.spool';
import { AccountingReceiptSpool } from '../accounting/contributions/accounting-receipt.spool';
import { AccountingVatReturnSpool } from '../accounting/contributions/accounting-vat-return.spool';
import { CostCenterJournalSpool } from '../cost-centers/contributions/cost-center-journal.spool';
import { DatevExportSpool } from '../datev/contributions/datev-export.spool';
import { CollectionCaseFileSpool } from '../dunning/contributions/collection-case-file.spool';
import { DunningNoticeDelivery } from '../dunning/contributions/dunning-notice.delivery';
import { DunningNoticeSpool } from '../dunning/contributions/dunning-notice.spool';
import { InventoryLabelsSpool } from '../inventory/contributions/inventory-labels.spool';
import { InventoryMovementSpool } from '../inventory/contributions/inventory-movement.spool';
import { CreditNoteDelivery } from '../invoices/contributions/credit-note.delivery';
import { InvoiceDocumentSpool } from '../invoices/contributions/invoice-document.spool';
import { InvoiceDelivery } from '../invoices/contributions/invoice.delivery';
import { OfferDocumentSpool } from '../offers/contributions/offer-document.spool';
import { OfferDelivery } from '../offers/contributions/offer.delivery';
import { OrderConfirmationDelivery } from '../offers/contributions/order-confirmation.delivery';
import { ProjectEffortReportSpool } from '../projects/contributions/project-effort-report.spool';
import { SupplierInvoiceDocumentSpool } from '../supplier-invoices/contributions/supplier-invoice-document.spool';
import { VehicleAccidentReportSpool } from '../vehicles/contributions/vehicle-accident-report.spool';
import { VehicleAttachmentSpool } from '../vehicles/contributions/vehicle-attachment.spool';
import { VehicleLogbookSpool } from '../vehicles/contributions/vehicle-logbook.spool';

import { AccountingCapabilities } from './accounting-capabilities';
import { BooksCurrencyGuard } from './books-currency-guard';
import { DatevCapabilities } from './datev-capabilities';
import { InvoicesCapabilities } from './invoices-capabilities';

/** What the business areas of this library tell other areas. Each entry moves into the library of its area. */
export const PLATFORM_CONTRIBUTIONS = [
  defineDecabillArea({
    key: 'accounting',
    contributes: [
      SETTING_GUARD(BooksCurrencyGuard),
      CAPABILITIES(AccountingCapabilities),
      SPOOL_KINDS({
        kind: SpoolJobKind.ACCOUNTING_EXPORT,
        scopes: ['accounting_audit:admin'],
        handler: AccountingExportSpool,
      }),
      SPOOL_KINDS({
        kind: SpoolJobKind.ACCOUNTING_IMPORT_FILE,
        scopes: ['accounting_audit:admin'],
        handler: AccountingImportFileSpool,
      }),
      SPOOL_KINDS({
        kind: SpoolJobKind.ACCOUNTING_RECEIPT,
        scopes: ['accounting_audit:admin'],
        handler: AccountingReceiptSpool,
      }),
      SPOOL_KINDS({
        kind: SpoolJobKind.ACCOUNTING_VAT_RETURN,
        scopes: ['accounting_audit:admin'],
        handler: AccountingVatReturnSpool,
      }),
    ],
  }),
  defineDecabillArea({
    key: 'datev',
    contributes: [
      CAPABILITIES(DatevCapabilities),
      SPOOL_KINDS({ kind: SpoolJobKind.DATEV_EXPORT_DOWNLOAD, scopes: ['datev:admin'], handler: DatevExportSpool }),
    ],
  }),
  defineDecabillArea({
    key: 'invoices',
    contributes: [
      CAPABILITIES(InvoicesCapabilities),
      SPOOL_KINDS({ kind: SpoolJobKind.INVOICE_DOCUMENT, scopes: ['invoices:admin'], handler: InvoiceDocumentSpool }),
      DELIVERABLE_DOCUMENTS({
        type: DeliverableDocumentType.CREDIT_NOTE,
        title: 'Credit note',
        scope: 'invoices:admin',
        source: CreditNoteDelivery,
      }),
      DELIVERABLE_DOCUMENTS({
        type: DeliverableDocumentType.INVOICE,
        title: 'Invoice',
        scope: 'invoices:admin',
        source: InvoiceDelivery,
      }),
    ],
  }),
  defineDecabillArea({
    key: 'cost-centers',
    contributes: [
      SPOOL_KINDS({
        kind: SpoolJobKind.COST_CENTER_JOURNAL,
        scopes: ['cost_centers:admin'],
        handler: CostCenterJournalSpool,
      }),
    ],
  }),
  defineDecabillArea({
    key: 'dunning',
    contributes: [
      SPOOL_KINDS({
        kind: SpoolJobKind.COLLECTION_CASE_FILE,
        scopes: ['collection:admin'],
        handler: CollectionCaseFileSpool,
      }),
      SPOOL_KINDS({ kind: SpoolJobKind.DUNNING_NOTICE, scopes: ['dunning:admin'], handler: DunningNoticeSpool }),
      DELIVERABLE_DOCUMENTS({
        type: DeliverableDocumentType.DUNNING_NOTICE,
        title: 'Dunning notice',
        scope: 'dunning:admin',
        source: DunningNoticeDelivery,
      }),
    ],
  }),
  defineDecabillArea({
    key: 'inventory',
    contributes: [
      SPOOL_KINDS({ kind: SpoolJobKind.INVENTORY_LABELS, scopes: ['inventory:admin'], handler: InventoryLabelsSpool }),
      SPOOL_KINDS({
        kind: SpoolJobKind.INVENTORY_MOVEMENT,
        scopes: ['inventory:admin'],
        handler: InventoryMovementSpool,
      }),
    ],
  }),
  defineDecabillArea({
    key: 'offers',
    contributes: [
      SPOOL_KINDS({ kind: SpoolJobKind.OFFER_DOCUMENT, scopes: ['offers:admin'], handler: OfferDocumentSpool }),
      DELIVERABLE_DOCUMENTS({
        type: DeliverableDocumentType.OFFER,
        title: 'Offer',
        scope: 'offers:admin',
        source: OfferDelivery,
      }),
      // As before, and not the permission of offers
      DELIVERABLE_DOCUMENTS({
        type: DeliverableDocumentType.ORDER_CONFIRMATION,
        title: 'Order confirmation',
        scope: 'invoices:admin',
        source: OrderConfirmationDelivery,
      }),
    ],
  }),
  defineDecabillArea({
    key: 'projects',
    contributes: [
      SPOOL_KINDS({
        kind: SpoolJobKind.PROJECT_EFFORT_REPORT,
        scopes: ['projects:admin'],
        handler: ProjectEffortReportSpool,
      }),
    ],
  }),
  defineDecabillArea({
    key: 'supplier-invoices',
    contributes: [
      SPOOL_KINDS({
        kind: SpoolJobKind.SUPPLIER_INVOICE_DOCUMENT,
        scopes: ['supplier_invoices:admin'],
        handler: SupplierInvoiceDocumentSpool,
      }),
    ],
  }),
  defineDecabillArea({
    key: 'vehicles',
    contributes: [
      SPOOL_KINDS({
        kind: SpoolJobKind.VEHICLE_ACCIDENT_REPORT,
        scopes: ['vehicles:admin'],
        handler: VehicleAccidentReportSpool,
      }),
      SPOOL_KINDS({
        kind: SpoolJobKind.VEHICLE_ATTACHMENT,
        scopes: ['vehicles:admin'],
        handler: VehicleAttachmentSpool,
      }),
      SPOOL_KINDS({
        kind: SpoolJobKind.VEHICLE_LOGBOOK,
        scopes: ['vehicle_trips:admin'],
        handler: VehicleLogbookSpool,
      }),
    ],
  }),
];
