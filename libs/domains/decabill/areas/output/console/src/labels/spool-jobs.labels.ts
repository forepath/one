import type { SpoolJobKind, SpoolJobStatus, SpoolOutputTarget } from '@decabill/output-api';
import type { FpcTableState } from '@forepath/shared/frontend/ui-components';

/** Other kinds show their key. */
export const SPOOL_JOB_KIND_LABELS: Readonly<Partial<Record<SpoolJobKind, string>>> = {
  'document.send': $localize`:@@output-jobs-kindDocumentSend:Document send`,
  'print.inventory_labels': $localize`:@@output-jobs-kindLabels:Labels`,
  'print.inventory_movement': $localize`:@@output-jobs-kindMovement:Inventory document`,
  'print.project_effort_report': $localize`:@@output-jobs-kindEffortReport:Effort report`,
  'print.invoice_document': $localize`:@@output-jobs-kindInvoiceDocument:Invoice document`,
  'print.dunning_notice': $localize`:@@output-jobs-kindDunningNotice:Dunning notice`,
  'print.collection_case_file': $localize`:@@output-jobs-kindCollectionCaseFile:Collection case file`,
  'print.offer_document': $localize`:@@output-jobs-kindOfferDocument:Offer document`,
  'print.supplier_invoice_document': $localize`:@@output-jobs-kindSupplierInvoiceDocument:Supplier invoice document`,
  'print.accounting_receipt': $localize`:@@output-jobs-kindAccountingReceipt:Accounting receipt`,
  'print.accounting_import_file': $localize`:@@output-jobs-kindAccountingImportFile:Bank import file`,
  'print.vehicle_logbook': $localize`:@@output-jobs-kindVehicleLogbook:Logbook`,
  'print.vehicle_accident_report': $localize`:@@output-jobs-kindVehicleAccidentReport:Accident report`,
  'print.vehicle_attachment': $localize`:@@output-jobs-kindVehicleAttachment:Vehicle document`,
  'export.datev_download': $localize`:@@output-jobs-kindDatevDownload:DATEV export`,
  'export.accounting': $localize`:@@output-jobs-kindAccountingExport:Accounting export`,
  'export.accounting_vat_return': $localize`:@@output-jobs-kindAccountingVatReturn:VAT return export`,
  'export.cost_center_journal': $localize`:@@output-jobs-kindCostCenterJournal:Cost center journal`,
};

export const SPOOL_OUTPUT_TARGET_LABELS: Record<SpoolOutputTarget, string> = {
  download: $localize`:@@output-jobs-targetDownload:Download`,
  email: $localize`:@@output-jobs-targetEmail:Email`,
  postal: $localize`:@@output-jobs-targetPostal:Letter`,
};

export const SPOOL_JOB_STATES: Record<SpoolJobStatus, FpcTableState> = {
  queued: { label: $localize`:@@output-jobs-statusQueued:Queued`, tone: 'info', icon: 'hourglass-split' },
  processing: {
    label: $localize`:@@output-jobs-statusProcessing:Processing`,
    tone: 'info',
    icon: 'arrow-repeat',
  },
  completed: {
    label: $localize`:@@output-jobs-statusCompleted:Completed`,
    tone: 'success',
    icon: 'check-circle-fill',
  },
  failed: { label: $localize`:@@output-jobs-statusFailed:Failed`, tone: 'danger', icon: 'x-circle-fill' },
  cancelled: {
    label: $localize`:@@output-jobs-statusCancelled:Cancelled`,
    tone: 'neutral',
    icon: 'slash-circle',
  },
};
