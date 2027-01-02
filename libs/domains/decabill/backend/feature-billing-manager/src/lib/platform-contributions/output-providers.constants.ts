import type { Provider } from '@nestjs/common';

import { AccountingExportSpool } from '../accounting/contributions/accounting-export.spool';
import { AccountingImportFileSpool } from '../accounting/contributions/accounting-import-file.spool';
import { AccountingReceiptSpool } from '../accounting/contributions/accounting-receipt.spool';
import { AccountingVatReturnSpool } from '../accounting/contributions/accounting-vat-return.spool';
import { AccountingPrintsService } from '../accounting/services/accounting-prints.service';
import { CostCenterJournalSpool } from '../cost-centers/contributions/cost-center-journal.spool';
import { CostCenterPrintsService } from '../cost-centers/services/cost-center-prints.service';
import { DatevExportSpool } from '../datev/contributions/datev-export.spool';
import { DatevPrintsService } from '../datev/services/datev-prints.service';
import { CollectionCaseFileSpool } from '../dunning/contributions/collection-case-file.spool';
import { DunningNoticeDelivery } from '../dunning/contributions/dunning-notice.delivery';
import { DunningNoticeSpool } from '../dunning/contributions/dunning-notice.spool';
import { DunningPrintsService } from '../dunning/services/dunning-prints.service';
import { InventoryLabelsSpool } from '../inventory/contributions/inventory-labels.spool';
import { InventoryMovementSpool } from '../inventory/contributions/inventory-movement.spool';
import { InventoryPrintsService } from '../inventory/services/inventory-prints.service';
import { CreditNoteDelivery } from '../invoices/contributions/credit-note.delivery';
import { InvoiceDocumentSpool } from '../invoices/contributions/invoice-document.spool';
import { InvoiceDelivery } from '../invoices/contributions/invoice.delivery';
import { InvoicePrintsService } from '../invoices/services/invoice-prints.service';
import { OfferDocumentSpool } from '../offers/contributions/offer-document.spool';
import { OfferDelivery } from '../offers/contributions/offer.delivery';
import { OrderConfirmationDelivery } from '../offers/contributions/order-confirmation.delivery';
import { OfferPrintsService } from '../offers/services/offer-prints.service';
import { ProjectEffortReportSpool } from '../projects/contributions/project-effort-report.spool';
import { ProjectPrintsService } from '../projects/services/project-prints.service';
import { SupplierInvoiceDocumentSpool } from '../supplier-invoices/contributions/supplier-invoice-document.spool';
import { SupplierInvoicePrintsService } from '../supplier-invoices/services/supplier-invoice-prints.service';
import { VehicleAccidentReportSpool } from '../vehicles/contributions/vehicle-accident-report.spool';
import { VehicleAttachmentSpool } from '../vehicles/contributions/vehicle-attachment.spool';
import { VehicleLogbookSpool } from '../vehicles/contributions/vehicle-logbook.spool';
import { VehiclePrintsService } from '../vehicles/services/vehicle-prints.service';

/** What the business areas of this library print and send. Each line moves into the library of its area. */
export const OUTPUT_PROVIDERS: Provider[] = [
  AccountingExportSpool,
  AccountingImportFileSpool,
  AccountingReceiptSpool,
  AccountingVatReturnSpool,
  AccountingPrintsService,
  CostCenterJournalSpool,
  CostCenterPrintsService,
  DatevExportSpool,
  DatevPrintsService,
  CollectionCaseFileSpool,
  DunningNoticeDelivery,
  DunningNoticeSpool,
  DunningPrintsService,
  InventoryLabelsSpool,
  InventoryMovementSpool,
  InventoryPrintsService,
  CreditNoteDelivery,
  InvoiceDocumentSpool,
  InvoiceDelivery,
  InvoicePrintsService,
  OfferDocumentSpool,
  OfferDelivery,
  OrderConfirmationDelivery,
  OfferPrintsService,
  ProjectEffortReportSpool,
  ProjectPrintsService,
  SupplierInvoiceDocumentSpool,
  SupplierInvoicePrintsService,
  VehicleAccidentReportSpool,
  VehicleAttachmentSpool,
  VehicleLogbookSpool,
  VehiclePrintsService,
];
