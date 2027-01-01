/**
 * Decabill action center item types. The billing console presents each type (texts, icon, deep link); keep both in
 * sync (`libs/domains/decabill/frontend/feature-billing-console/src/lib/action-center`).
 */
export const DECABILL_ACTION_TYPES = {
  // setup / onboarding (highlighted)
  setupIssuer: 'decabill.setup.issuer',
  setupIssuerDetails: 'decabill.setup.issuer_details',
  setupAccounting: 'decabill.setup.accounting',
  setupAccountingCurrency: 'decabill.setup.accounting_currency',
  setupDatev: 'decabill.setup.datev',
  setupFirstCustomer: 'decabill.setup.first_customer',
  // receivables
  invoicesUnsent: 'decabill.invoices.unsent',
  creditNotesUnsent: 'decabill.invoices.credit_note_unsent',
  invoicesDraft: 'decabill.invoices.draft',
  invoicesOverdue: 'decabill.invoices.overdue',
  invoicesAutoPaymentExhausted: 'decabill.invoices.auto_payment_exhausted',
  // dunning / collection
  dunningDue: 'decabill.dunning.due',
  dunningReadyForCollection: 'decabill.dunning.ready_for_collection',
  dunningNoticesUnsent: 'decabill.dunning.notices_unsent',
  collectionFailed: 'decabill.collection.failed',
  collectionSettled: 'decabill.collection.settled',
  // offers
  offersDraft: 'decabill.offers.draft',
  offersUnsent: 'decabill.offers.unsent',
  offersExpiring: 'decabill.offers.expiring',
  offersFulfillmentFailed: 'decabill.offers.fulfillment_failed',
  // documents and e-signatures
  documentsAwaitingSignature: 'decabill.documents.awaiting_signature',
  documentsExpiring: 'decabill.documents.expiring',
  documentsDeclined: 'decabill.documents.declined',
  // payables
  supplierInvoicesDraft: 'decabill.payables.draft',
  supplierInvoicesDue: 'decabill.payables.due',
  supplierInvoicesMissingDocument: 'decabill.payables.missing_document',
  // customers / suppliers
  customersIncomplete: 'decabill.customers.incomplete',
  customersVatInvalid: 'decabill.customers.vat_invalid',
  suppliersIncomplete: 'decabill.suppliers.incomplete',
  employeesIncomplete: 'decabill.employees.incomplete',
  // subscriptions / provisioning
  provisioningFailed: 'decabill.subscriptions.provisioning_failed',
  addonsFailed: 'decabill.subscriptions.addon_failed',
  configChangesFailed: 'decabill.subscriptions.config_change_failed',
  backordersFailed: 'decabill.subscriptions.backorder_failed',
  servicesSuspended: 'decabill.subscriptions.services_suspended',
  customerDnsAccountsInvalid: 'decabill.subscriptions.customer_dns_account_invalid',
  customerCloudAccountsInvalid: 'decabill.subscriptions.customer_cloud_account_invalid',
  serverDeletionsFailed: 'decabill.subscriptions.server_deletion_failed',
  servicesLeftInCustomerCloud: 'decabill.subscriptions.left_in_customer_cloud',
  subscriptionsConfirmationPending: 'decabill.subscriptions.confirmation_pending',
  // services (host management add-ons: Antivirus, Update Manager, Interconnect)
  servicesAntivirusThreats: 'decabill.services.antivirus_threats',
  servicesAntivirusScannerDown: 'decabill.services.antivirus_scanner_down',
  servicesAntivirusSignaturesOutdated: 'decabill.services.antivirus_signatures_outdated',
  servicesRebootRequired: 'decabill.services.reboot_required',
  servicesSecurityUpdatesPending: 'decabill.services.security_updates_pending',
  servicesInterconnectLinkDown: 'decabill.services.interconnect_link_down',
  servicesAppInstallationsFailing: 'decabill.services.app_installations_failing',
  servicesBackupsFailed: 'decabill.services.backups_failed',
  servicesBackupsOverdue: 'decabill.services.backups_overdue',
  servicesBackupsNoTarget: 'decabill.services.backups_no_target',
  servicesAlertsActive: 'decabill.services.alerts_active',
  // domains (Domain add-on)
  domainsOrderFailed: 'decabill.domains.order_failed',
  domainsRenewalFailed: 'decabill.domains.renewal_failed',
  domainsOrderBlocked: 'decabill.domains.order_blocked',
  domainsZoneBlocked: 'decabill.domains.zone_blocked',
  domainsOwnerUnverified: 'decabill.domains.owner_unverified',
  domainsRegistrarProblem: 'decabill.domains.registrar_problem',
  domainsRegistrarBalanceLow: 'decabill.domains.registrar_balance_low',
  // shop
  articleOrdersConfirmationPending: 'decabill.orders.confirmation_pending',
  // inventory
  withdrawalRequestsPending: 'decabill.inventory.withdrawal_pending',
  /** Withdrawn goods with a delivery address that no dispatched shipment carries yet. */
  goodsAwaitingShipment: 'decabill.inventory.awaiting_shipment',
  lendingsOverdue: 'decabill.inventory.lending_overdue',
  articlesLowStock: 'decabill.inventory.low_stock',
  // accounting (only with BILLING_ACCOUNTING_ENABLED)
  accountingUnbooked: 'decabill.accounting.unbooked_documents',
  accountingPostingIssues: 'decabill.accounting.posting_issues',
  accountingBankUnmatched: 'decabill.accounting.bank_unmatched',
  accountingBankSuggested: 'decabill.accounting.bank_suggested',
  accountingBankImportFailed: 'decabill.accounting.bank_import_failed',
  accountingVatReturnsDue: 'decabill.accounting.vat_return_due',
  // cost accounting
  costCentersNoDefault: 'decabill.cost_centers.no_default',
  costCentersUnassigned: 'decabill.cost_centers.unassigned',
  // fleet (vehicles, logbook)
  vehicleMaintenanceOverdue: 'decabill.vehicles.maintenance_overdue',
  vehicleMaintenanceDue: 'decabill.vehicles.maintenance_due',
  vehicleLicenceChecksDue: 'decabill.vehicles.licence_check_due',
  vehicleTripsIncomplete: 'decabill.vehicles.trips_incomplete',
  vehicleAccidentsOpen: 'decabill.vehicles.accidents_open',
  // delivery (spooler, postal letters)
  spoolJobsFailed: 'decabill.spooler.failed',
  lettersAttention: 'decabill.letters.attention',
  // DATEV (only with BILLING_DATEV_EXPORT_ENABLED)
  datevExportFailed: 'decabill.datev.export_failed',
} as const;

export type DecabillActionType = (typeof DECABILL_ACTION_TYPES)[keyof typeof DECABILL_ACTION_TYPES];

/** Display name of a customer / supplier profile (company, else first + last name). */
export const PROFILE_DISPLAY_NAME_SQL = (alias: string) =>
  `COALESCE(NULLIF(TRIM(${alias}.company), ''), NULLIF(TRIM(CONCAT_WS(' ', ${alias}.first_name, ${alias}.last_name)), ''))`;

/** Profile fields required for invoicing (see `CustomerProfilesService.isProfileComplete`). */
export const PROFILE_INCOMPLETE_SQL = (alias: string) =>
  ['first_name', 'last_name', 'email', 'address_line_1', 'postal_code', 'city', 'country']
    .map((column) => `COALESCE(TRIM(${alias}.${column}), '') = ''`)
    .join(' OR ');
