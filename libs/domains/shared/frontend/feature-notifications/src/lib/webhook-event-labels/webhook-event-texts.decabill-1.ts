import type { WebhookEventText } from './webhook-event-text.types';

/** Decabill webhook event texts (part 1). Built lazily by the caller so `$localize` runs after translations load. */
export function decabillWebhookEventTextsPart1(): Record<string, WebhookEventText> {
  return {
    'accounting.account.created': {
      label: $localize`:@@webhookEvent-accounting-account-created-label:Ledger account created`,
      description: $localize`:@@webhookEvent-accounting-account-created-description:A ledger account was added to a chart of accounts.`,
    },
    'accounting.account.deleted': {
      label: $localize`:@@webhookEvent-accounting-account-deleted-label:Ledger account deleted`,
      description: $localize`:@@webhookEvent-accounting-account-deleted-description:A ledger account was removed from a chart of accounts.`,
    },
    'accounting.account.updated': {
      label: $localize`:@@webhookEvent-accounting-account-updated-label:Ledger account updated`,
      description: $localize`:@@webhookEvent-accounting-account-updated-description:A ledger account of a chart of accounts was changed.`,
    },
    'accounting.bank_import.completed': {
      label: $localize`:@@webhookEvent-accounting-bank_import-completed-label:Bank statement import completed`,
      description: $localize`:@@webhookEvent-accounting-bank_import-completed-description:A bank statement file was imported and its transactions are ready for matching.`,
    },
    'accounting.bank_import.failed': {
      label: $localize`:@@webhookEvent-accounting-bank_import-failed-label:Bank statement import failed`,
      description: $localize`:@@webhookEvent-accounting-bank_import-failed-description:A bank statement file could not be imported.`,
    },
    'accounting.bank_import.rolled_back': {
      label: $localize`:@@webhookEvent-accounting-bank_import-rolled_back-label:Bank statement import rolled back`,
      description: $localize`:@@webhookEvent-accounting-bank_import-rolled_back-description:A bank statement import was rolled back and its transactions were removed.`,
    },
    'accounting.bank_transaction.ignored': {
      label: $localize`:@@webhookEvent-accounting-bank_transaction-ignored-label:Bank transaction ignored`,
      description: $localize`:@@webhookEvent-accounting-bank_transaction-ignored-description:A bank transaction was marked as ignored and will not be matched or posted.`,
    },
    'accounting.bank_transaction.matched': {
      label: $localize`:@@webhookEvent-accounting-bank_transaction-matched-label:Bank transaction matched`,
      description: $localize`:@@webhookEvent-accounting-bank_transaction-matched-description:A bank transaction was matched to an invoice, supplier invoice or ledger account.`,
    },
    'accounting.bank_transaction.unmatched': {
      label: $localize`:@@webhookEvent-accounting-bank_transaction-unmatched-label:Bank transaction unmatched`,
      description: $localize`:@@webhookEvent-accounting-bank_transaction-unmatched-description:The match of a bank transaction was removed, so it is open again.`,
    },
    'accounting.chart.accounts_imported': {
      label: $localize`:@@webhookEvent-accounting-chart-accounts_imported-label:Accounts imported into chart`,
      description: $localize`:@@webhookEvent-accounting-chart-accounts_imported-description:Ledger accounts were imported into a chart of accounts.`,
    },
    'accounting.chart.created': {
      label: $localize`:@@webhookEvent-accounting-chart-created-label:Chart of accounts created`,
      description: $localize`:@@webhookEvent-accounting-chart-created-description:A chart of accounts was created.`,
    },
    'accounting.depreciation.booked': {
      label: $localize`:@@webhookEvent-accounting-depreciation-booked-label:Depreciation booked`,
      description: $localize`:@@webhookEvent-accounting-depreciation-booked-description:Scheduled depreciation of fixed assets was posted to the journal.`,
    },
    'accounting.financial_account.sync_failed': {
      label: $localize`:@@webhookEvent-accounting-financial_account-sync_failed-label:Financial account sync failed`,
      description: $localize`:@@webhookEvent-accounting-financial_account-sync_failed-description:The balance of a bank or payment provider account could not be synchronized.`,
    },
    'accounting.fiscal_year.closed': {
      label: $localize`:@@webhookEvent-accounting-fiscal_year-closed-label:Fiscal year closed`,
      description: $localize`:@@webhookEvent-accounting-fiscal_year-closed-description:A fiscal year was closed and its balances were carried forward.`,
    },
    'accounting.fiscal_year.opened': {
      label: $localize`:@@webhookEvent-accounting-fiscal_year-opened-label:Fiscal year opened`,
      description: $localize`:@@webhookEvent-accounting-fiscal_year-opened-description:A new fiscal year was opened for bookkeeping.`,
    },
    'accounting.fixed_asset.created': {
      label: $localize`:@@webhookEvent-accounting-fixed_asset-created-label:Fixed asset created`,
      description: $localize`:@@webhookEvent-accounting-fixed_asset-created-description:A fixed asset was added to the asset register.`,
    },
    'accounting.fixed_asset.disposed': {
      label: $localize`:@@webhookEvent-accounting-fixed_asset-disposed-label:Fixed asset disposed`,
      description: $localize`:@@webhookEvent-accounting-fixed_asset-disposed-description:The disposal of a fixed asset was posted and it left the asset register.`,
    },
    'accounting.journal_entry.posted': {
      label: $localize`:@@webhookEvent-accounting-journal_entry-posted-label:Journal entry posted`,
      description: $localize`:@@webhookEvent-accounting-journal_entry-posted-description:A journal entry was posted to the ledger.`,
    },
    'accounting.journal_entry.reversed': {
      label: $localize`:@@webhookEvent-accounting-journal_entry-reversed-label:Journal entry reversed`,
      description: $localize`:@@webhookEvent-accounting-journal_entry-reversed-description:A posted journal entry was reversed by a counter entry.`,
    },
    'accounting.period.locked': {
      label: $localize`:@@webhookEvent-accounting-period-locked-label:Accounting period locked`,
      description: $localize`:@@webhookEvent-accounting-period-locked-description:An accounting period was locked, so no further entries can be posted into it.`,
    },
    'accounting.posting_issue.created': {
      label: $localize`:@@webhookEvent-accounting-posting_issue-created-label:Posting issue created`,
      description: $localize`:@@webhookEvent-accounting-posting_issue-created-description:A document could not be posted automatically and needs attention.`,
    },
    'accounting.posting_issue.resolved': {
      label: $localize`:@@webhookEvent-accounting-posting_issue-resolved-label:Posting issue resolved`,
      description: $localize`:@@webhookEvent-accounting-posting_issue-resolved-description:A posting issue was resolved and the document is now posted or dismissed.`,
    },
    'accounting.vat_return.computed': {
      label: $localize`:@@webhookEvent-accounting-vat_return-computed-label:VAT return computed`,
      description: $localize`:@@webhookEvent-accounting-vat_return-computed-description:A VAT return was computed for a reporting period.`,
    },
    'accounting.vat_return.paid': {
      label: $localize`:@@webhookEvent-accounting-vat_return-paid-label:VAT return paid`,
      description: $localize`:@@webhookEvent-accounting-vat_return-paid-description:A VAT return was marked as paid.`,
    },
    'accounting.vat_return.submitted': {
      label: $localize`:@@webhookEvent-accounting-vat_return-submitted-label:VAT return submitted`,
      description: $localize`:@@webhookEvent-accounting-vat_return-submitted-description:A VAT return was marked as submitted to the tax office.`,
    },
    'addon.activated': {
      label: $localize`:@@webhookEvent-addon-activated-label:Add-on activated`,
      description: $localize`:@@webhookEvent-addon-activated-description:An add-on was activated on a subscription.`,
    },
    'addon.collection_failed': {
      label: $localize`:@@webhookEvent-addon-collection_failed-label:Add-on data collection failed`,
      description: $localize`:@@webhookEvent-addon-collection_failed-description:Information for an active add-on of a subscription could not be collected from its service.`,
    },
    'addon.created': {
      label: $localize`:@@webhookEvent-addon-created-label:Add-on created`,
      description: $localize`:@@webhookEvent-addon-created-description:An add-on was added to the catalog.`,
    },
    'addon.deactivated': {
      label: $localize`:@@webhookEvent-addon-deactivated-label:Add-on deactivated`,
      description: $localize`:@@webhookEvent-addon-deactivated-description:An add-on was deactivated on a subscription.`,
    },
    'addon.deleted': {
      label: $localize`:@@webhookEvent-addon-deleted-label:Add-on deleted`,
      description: $localize`:@@webhookEvent-addon-deleted-description:An add-on was removed from the catalog.`,
    },
    'addon.meter_attached': {
      label: $localize`:@@webhookEvent-addon-meter_attached-label:Meter attached to add-on`,
      description: $localize`:@@webhookEvent-addon-meter_attached-description:A usage meter was attached to an add-on.`,
    },
    'addon.meter_detached': {
      label: $localize`:@@webhookEvent-addon-meter_detached-label:Meter detached from add-on`,
      description: $localize`:@@webhookEvent-addon-meter_detached-description:A usage meter was detached from an add-on.`,
    },
    'addon.meter_updated': {
      label: $localize`:@@webhookEvent-addon-meter_updated-label:Add-on meter updated`,
      description: $localize`:@@webhookEvent-addon-meter_updated-description:The pricing of a usage meter attached to an add-on was changed.`,
    },
    'addon.provision_failed': {
      label: $localize`:@@webhookEvent-addon-provision_failed-label:Add-on provisioning failed`,
      description: $localize`:@@webhookEvent-addon-provision_failed-description:An add-on could not be set up for a subscription.`,
    },
    'addon.teardown_failed': {
      label: $localize`:@@webhookEvent-addon-teardown_failed-label:Add-on teardown failed`,
      description: $localize`:@@webhookEvent-addon-teardown_failed-description:An add-on could not be removed from a subscription's service.`,
    },
    'addon.action_performed': {
      label: $localize`:@@webhookEvent-addon-action_performed-label:Add-on action performed`,
      description: $localize`:@@webhookEvent-addon-action_performed-description:An action of a module add-on was performed on a service (e.g. a container restart, a scan or a firewall change).`,
    },
    'addon.notice': {
      label: $localize`:@@webhookEvent-addon-notice-label:Module notice`,
      description: $localize`:@@webhookEvent-addon-notice-description:An add-on, provider, stack or script module reported a state change of a service (e.g. pending security updates or outdated virus signatures).`,
    },
    'addon.notice_resolved': {
      label: $localize`:@@webhookEvent-addon-notice_resolved-label:Module notice resolved`,
      description: $localize`:@@webhookEvent-addon-notice_resolved-description:A condition a module notice reported is over (e.g. the virus scanner runs again or no security updates are pending anymore).`,
    },
    'antivirus_scan.completed': {
      label: $localize`:@@webhookEvent-antivirus_scan-completed-label:Antivirus scan completed`,
      description: $localize`:@@webhookEvent-antivirus_scan-completed-description:An antivirus scan of a service finished.`,
    },
    'antivirus_scan.failed': {
      label: $localize`:@@webhookEvent-antivirus_scan-failed-label:Antivirus scan failed`,
      description: $localize`:@@webhookEvent-antivirus_scan-failed-description:An antivirus scan of a service could not be completed.`,
    },
    'antivirus_threat.detected': {
      label: $localize`:@@webhookEvent-antivirus_threat-detected-label:Threats detected`,
      description: $localize`:@@webhookEvent-antivirus_threat-detected-description:An antivirus scan found infected files on a service.`,
    },
    'addon.updated': {
      label: $localize`:@@webhookEvent-addon-updated-label:Add-on updated`,
      description: $localize`:@@webhookEvent-addon-updated-description:An add-on in the catalog was changed.`,
    },
    'article.created': {
      label: $localize`:@@webhookEvent-article-created-label:Article created`,
      description: $localize`:@@webhookEvent-article-created-description:An inventory article was created.`,
    },
    'article.deleted': {
      label: $localize`:@@webhookEvent-article-deleted-label:Article deleted`,
      description: $localize`:@@webhookEvent-article-deleted-description:An inventory article was deleted.`,
    },
    'article.low_stock': {
      label: $localize`:@@webhookEvent-article-low_stock-label:Article stock low`,
      description: $localize`:@@webhookEvent-article-low_stock-description:The stock of an inventory article fell to or below its reorder point.`,
    },
    'article.updated': {
      label: $localize`:@@webhookEvent-article-updated-label:Article updated`,
      description: $localize`:@@webhookEvent-article-updated-description:An inventory article was changed.`,
    },
    'article_order.backordered': {
      label: $localize`:@@webhookEvent-article_order-backordered-label:Article order backordered`,
      description: $localize`:@@webhookEvent-article_order-backordered-description:Sent when a shop order waits for stock (backorder).`,
    },
    'article_order.cancelled': {
      label: $localize`:@@webhookEvent-article_order-cancelled-label:Article order cancelled`,
      description: $localize`:@@webhookEvent-article_order-cancelled-description:Sent when a customer cancels a shop order before it was invoiced.`,
    },
    'article_order.confirmed': {
      label: $localize`:@@webhookEvent-article_order-confirmed-label:Article order confirmed`,
      description: $localize`:@@webhookEvent-article_order-confirmed-description:Sent when a shop order is confirmed and invoiced.`,
    },
    'article_order.created': {
      label: $localize`:@@webhookEvent-article_order-created-label:Article order created`,
      description: $localize`:@@webhookEvent-article_order-created-description:Sent when a customer places a shop order.`,
    },
    'article_order.declined': {
      label: $localize`:@@webhookEvent-article_order-declined-label:Article order declined`,
      description: $localize`:@@webhookEvent-article_order-declined-description:Sent when an administrator declines a shop order.`,
    },
    'article_order.shipped': {
      label: $localize`:@@webhookEvent-article_order-shipped-label:Article order shipped`,
      description: $localize`:@@webhookEvent-article_order-shipped-description:Sent when every article of a shop order is in a dispatched shipment.`,
    },
    'article_order.withdrawn': {
      label: $localize`:@@webhookEvent-article_order-withdrawn-label:Article order withdrawn`,
      description: $localize`:@@webhookEvent-article_order-withdrawn-description:Sent when a customer withdraws a shop order before its fulfilment started.`,
    },
    'checkout.completed': {
      label: $localize`:@@webhookEvent-checkout-completed-label:Checkout completed`,
      description: $localize`:@@webhookEvent-checkout-completed-description:Sent when a customer orders the cart, with the article order and subscriptions placed.`,
    },
    'auto_billing.disabled': {
      label: $localize`:@@webhookEvent-auto_billing-disabled-label:Auto billing disabled`,
      description: $localize`:@@webhookEvent-auto_billing-disabled-description:Automatic billing was turned off for a customer profile.`,
    },
    'auto_billing.enabled': {
      label: $localize`:@@webhookEvent-auto_billing-enabled-label:Auto billing enabled`,
      description: $localize`:@@webhookEvent-auto_billing-enabled-description:Automatic billing was turned on for a customer profile.`,
    },
    'backorder.canceled': {
      label: $localize`:@@webhookEvent-backorder-canceled-label:Backorder canceled`,
      description: $localize`:@@webhookEvent-backorder-canceled-description:A backorder for an unavailable server configuration was canceled.`,
    },
    'backorder.created': {
      label: $localize`:@@webhookEvent-backorder-created-label:Backorder created`,
      description: $localize`:@@webhookEvent-backorder-created-description:A backorder was created because the requested server configuration was not available.`,
    },
    'backorder.fulfilled': {
      label: $localize`:@@webhookEvent-backorder-fulfilled-label:Backorder fulfilled`,
      description: $localize`:@@webhookEvent-backorder-fulfilled-description:A backorder was fulfilled and its subscription could be set up.`,
    },
    'collection_case.closed': {
      label: $localize`:@@webhookEvent-collection_case-closed-label:Collection case closed`,
      description: $localize`:@@webhookEvent-collection_case-closed-description:A debt collection case was closed.`,
    },
    'collection_case.created': {
      label: $localize`:@@webhookEvent-collection_case-created-label:Collection case created`,
      description: $localize`:@@webhookEvent-collection_case-created-description:An overdue invoice was handed over to debt collection and a collection case was opened.`,
    },
    'collection_case.failed': {
      label: $localize`:@@webhookEvent-collection_case-failed-label:Collection case submission failed`,
      description: $localize`:@@webhookEvent-collection_case-failed-description:A collection case could not be submitted to the debt collection provider.`,
    },
    'collection_case.payout_recorded': {
      label: $localize`:@@webhookEvent-collection_case-payout_recorded-label:Collection payout recorded`,
      description: $localize`:@@webhookEvent-collection_case-payout_recorded-description:A payout from the debt collection agency was recorded on a collection case.`,
    },
    'collection_case.submitted': {
      label: $localize`:@@webhookEvent-collection_case-submitted-label:Collection case submitted`,
      description: $localize`:@@webhookEvent-collection_case-submitted-description:A collection case was submitted to the debt collection provider.`,
    },
    'cost_center.allocation.booked': {
      label: $localize`:@@webhookEvent-cost_center-allocation-booked-label:Cost allocation booked`,
      description: $localize`:@@webhookEvent-cost_center-allocation-booked-description:An allocation run distributed costs to cost centers using an allocation key.`,
    },
    'cost_center.allocation.reversed': {
      label: $localize`:@@webhookEvent-cost_center-allocation-reversed-label:Cost allocation reversed`,
      description: $localize`:@@webhookEvent-cost_center-allocation-reversed-description:A cost allocation run was reversed.`,
    },
    'cost_center.allocation_key.created': {
      label: $localize`:@@webhookEvent-cost_center-allocation_key-created-label:Allocation key created`,
      description: $localize`:@@webhookEvent-cost_center-allocation_key-created-description:An allocation key for distributing costs to cost centers was created.`,
    },
    'cost_center.allocation_key.deleted': {
      label: $localize`:@@webhookEvent-cost_center-allocation_key-deleted-label:Allocation key deleted`,
      description: $localize`:@@webhookEvent-cost_center-allocation_key-deleted-description:An allocation key for cost centers was deleted.`,
    },
    'cost_center.allocation_key.updated': {
      label: $localize`:@@webhookEvent-cost_center-allocation_key-updated-label:Allocation key updated`,
      description: $localize`:@@webhookEvent-cost_center-allocation_key-updated-description:An allocation key for cost centers was changed.`,
    },
    'cost_center.assignment.updated': {
      label: $localize`:@@webhookEvent-cost_center-assignment-updated-label:Cost center assignment updated`,
      description: $localize`:@@webhookEvent-cost_center-assignment-updated-description:The cost center assigned to a document or record was changed.`,
    },
    'cost_center.budget.deleted': {
      label: $localize`:@@webhookEvent-cost_center-budget-deleted-label:Cost center budget deleted`,
      description: $localize`:@@webhookEvent-cost_center-budget-deleted-description:A budget of a cost center was deleted.`,
    },
    'cost_center.budget.saved': {
      label: $localize`:@@webhookEvent-cost_center-budget-saved-label:Cost center budget saved`,
      description: $localize`:@@webhookEvent-cost_center-budget-saved-description:A budget of a cost center was created or changed.`,
    },
    'cost_center.created': {
      label: $localize`:@@webhookEvent-cost_center-created-label:Cost center created`,
      description: $localize`:@@webhookEvent-cost_center-created-description:A cost center was created.`,
    },
    'cost_center.deleted': {
      label: $localize`:@@webhookEvent-cost_center-deleted-label:Cost center deleted`,
      description: $localize`:@@webhookEvent-cost_center-deleted-description:A cost center was deleted.`,
    },
    'cost_center.reallocation.booked': {
      label: $localize`:@@webhookEvent-cost_center-reallocation-booked-label:Cost center reallocation booked`,
      description: $localize`:@@webhookEvent-cost_center-reallocation-booked-description:A manual reallocation moved an amount from one cost center to another.`,
    },
    'cost_center.reallocation.reversed': {
      label: $localize`:@@webhookEvent-cost_center-reallocation-reversed-label:Cost center reallocation reversed`,
      description: $localize`:@@webhookEvent-cost_center-reallocation-reversed-description:A manual cost center reallocation was reversed.`,
    },
    'cost_center.updated': {
      label: $localize`:@@webhookEvent-cost_center-updated-label:Cost center updated`,
      description: $localize`:@@webhookEvent-cost_center-updated-description:A cost center was changed.`,
    },
    'credit_note.created': {
      label: $localize`:@@webhookEvent-credit_note-created-label:Credit note created`,
      description: $localize`:@@webhookEvent-credit_note-created-description:A credit note was created for an invoice.`,
    },
    'customer_profile.created': {
      label: $localize`:@@webhookEvent-customer_profile-created-label:Customer profile created`,
      description: $localize`:@@webhookEvent-customer_profile-created-description:A customer profile was created.`,
    },
    'customer_profile.custom_data_added': {
      label: $localize`:@@webhookEvent-customer_profile-custom_data_added-label:Customer custom data added`,
      description: $localize`:@@webhookEvent-customer_profile-custom_data_added-description:A custom data entry was added to a customer profile.`,
    },
    'customer_profile.custom_data_deleted': {
      label: $localize`:@@webhookEvent-customer_profile-custom_data_deleted-label:Customer custom data deleted`,
      description: $localize`:@@webhookEvent-customer_profile-custom_data_deleted-description:A custom data entry was removed from a customer profile.`,
    },
    'customer_profile.custom_data_updated': {
      label: $localize`:@@webhookEvent-customer_profile-custom_data_updated-label:Customer custom data updated`,
      description: $localize`:@@webhookEvent-customer_profile-custom_data_updated-description:A custom data entry of a customer profile was changed.`,
    },
    'customer_profile.deleted': {
      label: $localize`:@@webhookEvent-customer_profile-deleted-label:Customer profile deleted`,
      description: $localize`:@@webhookEvent-customer_profile-deleted-description:A customer profile was deleted.`,
    },
    'customer_profile.updated': {
      label: $localize`:@@webhookEvent-customer_profile-updated-label:Customer profile updated`,
      description: $localize`:@@webhookEvent-customer_profile-updated-description:A customer profile was changed, for example its details, currency or VAT ID validation.`,
    },
    'customer_reference.created': {
      label: $localize`:@@webhookEvent-customer_reference-created-label:Customer reference registered`,
      description: $localize`:@@webhookEvent-customer_reference-created-description:Sent when a reference of a customer (purchase order, contract, project or buyer reference) is registered.`,
    },
    'customer_reference.deleted': {
      label: $localize`:@@webhookEvent-customer_reference-deleted-label:Customer reference deleted`,
      description: $localize`:@@webhookEvent-customer_reference-deleted-description:Sent when an unused reference of a customer is deleted.`,
    },
    'customer_reference.updated': {
      label: $localize`:@@webhookEvent-customer_reference-updated-label:Customer reference updated`,
      description: $localize`:@@webhookEvent-customer_reference-updated-description:Sent when the date, validity or label of a customer reference changes.`,
    },
    'customer_trust.level_changed': {
      label: $localize`:@@webhookEvent-customer_trust-level_changed-label:Customer trust level changed`,
      description: $localize`:@@webhookEvent-customer_trust-level_changed-description:The trust score of a customer moved to a different trust level.`,
    },
    'datev.creditor_range_exhausted': {
      label: $localize`:@@webhookEvent-datev-creditor_range_exhausted-label:DATEV creditor range exhausted`,
      description: $localize`:@@webhookEvent-datev-creditor_range_exhausted-description:No free creditor number is left in the configured DATEV creditor number range.`,
    },
    'datev.debtor_range_exhausted': {
      label: $localize`:@@webhookEvent-datev-debtor_range_exhausted-label:DATEV debtor range exhausted`,
      description: $localize`:@@webhookEvent-datev-debtor_range_exhausted-description:No free debtor number is left in the configured DATEV debtor number range.`,
    },
    'datev_export.completed': {
      label: $localize`:@@webhookEvent-datev_export-completed-label:DATEV export completed`,
      description: $localize`:@@webhookEvent-datev_export-completed-description:A DATEV export finished and is ready for download.`,
    },
    'datev_export.failed': {
      label: $localize`:@@webhookEvent-datev_export-failed-label:DATEV export failed`,
      description: $localize`:@@webhookEvent-datev_export-failed-description:A DATEV export could not be created.`,
    },
    'datev_export.started': {
      label: $localize`:@@webhookEvent-datev_export-started-label:DATEV export started`,
      description: $localize`:@@webhookEvent-datev_export-started-description:A DATEV export was started.`,
    },
    'dns_zone.created': {
      label: $localize`:@@webhookEvent-dns_zone-created-label:DNS zone created`,
      description: $localize`:@@webhookEvent-dns_zone-created-description:A DNS zone (platform or customer domain) was added.`,
    },
    'dns_zone.deleted': {
      label: $localize`:@@webhookEvent-dns_zone-deleted-label:DNS zone deleted`,
      description: $localize`:@@webhookEvent-dns_zone-deleted-description:A DNS zone was removed.`,
    },
    'dns_zone.grant.created': {
      label: $localize`:@@webhookEvent-dns_zone-grant-created-label:DNS zone granted`,
      description: $localize`:@@webhookEvent-dns_zone-grant-created-description:A zone or subdomain was granted to a service (DNS add-on).`,
    },
    'dns_zone.grant.deleted': {
      label: $localize`:@@webhookEvent-dns_zone-grant-deleted-label:DNS zone grant removed`,
      description: $localize`:@@webhookEvent-dns_zone-grant-deleted-description:A zone or subdomain was removed from a service; subdomain records were deleted.`,
    },
    'dns_zone.grant.updated': {
      label: $localize`:@@webhookEvent-dns_zone-grant-updated-label:DNS zone grant changed`,
      description: $localize`:@@webhookEvent-dns_zone-grant-updated-description:The customer access (read-only or writable) of a zone grant was changed.`,
    },
    'dns_zone.record.created': {
      label: $localize`:@@webhookEvent-dns_zone-record-created-label:DNS record created`,
      description: $localize`:@@webhookEvent-dns_zone-record-created-description:A DNS record was created through the DNS add-on.`,
    },
    'dns_zone.record.deleted': {
      label: $localize`:@@webhookEvent-dns_zone-record-deleted-label:DNS record deleted`,
      description: $localize`:@@webhookEvent-dns_zone-record-deleted-description:A DNS record was deleted through the DNS add-on.`,
    },
    'dns_zone.record.updated': {
      label: $localize`:@@webhookEvent-dns_zone-record-updated-label:DNS record updated`,
      description: $localize`:@@webhookEvent-dns_zone-record-updated-description:A DNS record was changed through the DNS add-on.`,
    },
    'domain.activated': {
      label: $localize`:@@webhookEvent-domain-activated-label:Domain active`,
      description: $localize`:@@webhookEvent-domain-activated-description:A domain was registered, transferred or connected.`,
    },
    'domain.failed': {
      label: $localize`:@@webhookEvent-domain-failed-label:Domain order failed`,
      description: $localize`:@@webhookEvent-domain-failed-description:A registration, transfer or connection was refused for good.`,
    },
    'domain.renewed': {
      label: $localize`:@@webhookEvent-domain-renewed-label:Domain renewed`,
      description: $localize`:@@webhookEvent-domain-renewed-description:A domain was renewed at the registrar for another year.`,
    },
    'domain.renewal_failed': {
      label: $localize`:@@webhookEvent-domain-renewal_failed-label:Domain renewal failed`,
      description: $localize`:@@webhookEvent-domain-renewal_failed-description:The renewal of a domain failed; without a renewal it expires.`,
    },
    'domain.expiring': {
      label: $localize`:@@webhookEvent-domain-expiring-label:Domain about to expire`,
      description: $localize`:@@webhookEvent-domain-expiring-description:A domain that is not renewed any more expires soon.`,
    },
    'domain.expired': {
      label: $localize`:@@webhookEvent-domain-expired-label:Domain expired`,
      description: $localize`:@@webhookEvent-domain-expired-description:A domain passed its expiry date without a renewal.`,
    },
    'domain.verification_required': {
      label: $localize`:@@webhookEvent-domain-verification_required-label:Domain owner must confirm`,
      description: $localize`:@@webhookEvent-domain-verification_required-description:The owner has to confirm the email address of the domain.`,
    },
    'domain.transfer_out': {
      label: $localize`:@@webhookEvent-domain-transfer_out-label:Domain leaves`,
      description: $localize`:@@webhookEvent-domain-transfer_out-description:A transfer to another registrar was started or completed.`,
    },
    'domain.ended': {
      label: $localize`:@@webhookEvent-domain-ended-label:Domain service ended`,
      description: $localize`:@@webhookEvent-domain-ended-description:The contract of a domain ended.`,
    },
    'node_agent.enrolled': {
      label: $localize`:@@webhookEvent-node_agent-enrolled-label:Node agent enrolled`,
      description: $localize`:@@webhookEvent-node_agent-enrolled-description:The node agent of a service registered with its one-time token.`,
    },
    'node_agent.online': {
      label: $localize`:@@webhookEvent-node_agent-online-label:Node agent back online`,
      description: $localize`:@@webhookEvent-node_agent-online-description:A node agent that was reported offline connected again.`,
    },
    'node_agent.offline': {
      label: $localize`:@@webhookEvent-node_agent-offline-label:Node agent offline`,
      description: $localize`:@@webhookEvent-node_agent-offline-description:A node agent was not heard from within the offline threshold.`,
    },
    'node_agent.key_rotated': {
      label: $localize`:@@webhookEvent-node_agent-key_rotated-label:Node agent key rotated`,
      description: $localize`:@@webhookEvent-node_agent-key_rotated-description:A node agent replaced its identity key.`,
    },
    'node_agent.revoked': {
      label: $localize`:@@webhookEvent-node_agent-revoked-label:Node agent revoked`,
      description: $localize`:@@webhookEvent-node_agent-revoked-description:A node agent was revoked (by an administrator or when its service was removed).`,
    },
    'node_action.failed': {
      label: $localize`:@@webhookEvent-node_action-failed-label:Node operation failed`,
      description: $localize`:@@webhookEvent-node_action-failed-description:A script or update run by a node agent failed, timed out or expired.`,
    },
    'firewall_rule.created': {
      label: $localize`:@@webhookEvent-firewall_rule-created-label:Firewall rule created`,
      description: $localize`:@@webhookEvent-firewall_rule-created-description:A firewall rule was added through the Network add-on.`,
    },
    'firewall_rule.deleted': {
      label: $localize`:@@webhookEvent-firewall_rule-deleted-label:Firewall rule deleted`,
      description: $localize`:@@webhookEvent-firewall_rule-deleted-description:A firewall rule was removed through the Network add-on.`,
    },
    'network_change.applied': {
      label: $localize`:@@webhookEvent-network_change-applied-label:Network change applied`,
      description: $localize`:@@webhookEvent-network_change-applied-description:A network or firewall change was applied and confirmed on a service.`,
    },
    'network_change.rolled_back': {
      label: $localize`:@@webhookEvent-network_change-rolled_back-label:Network change rolled back`,
      description: $localize`:@@webhookEvent-network_change-rolled_back-description:A network or firewall change was rolled back automatically because the service could not be reached afterwards.`,
    },
    'dns_zone.updated': {
      label: $localize`:@@webhookEvent-dns_zone-updated-label:DNS zone updated`,
      description: $localize`:@@webhookEvent-dns_zone-updated-description:The settings or plan offers of a DNS zone were changed.`,
    },
    'dns_zone.verified': {
      label: $localize`:@@webhookEvent-dns_zone-verified-label:DNS zone checked`,
      description: $localize`:@@webhookEvent-dns_zone-verified-description:The status and nameservers of a DNS zone were refreshed from the provider.`,
    },
    'dns_zone.activated': {
      label: $localize`:@@webhookEvent-dns_zone-activated-label:DNS zone activated`,
      description: $localize`:@@webhookEvent-dns_zone-activated-description:The nameservers of a domain were delegated and its records are live.`,
    },
    'dns_zone.expiring': {
      label: $localize`:@@webhookEvent-dns_zone-expiring-label:Unused DNS zone expiring`,
      description: $localize`:@@webhookEvent-dns_zone-expiring-description:A domain that was never delegated and belongs to no service is removed soon.`,
    },
    'dns_zone.expired': {
      label: $localize`:@@webhookEvent-dns_zone-expired-label:Unused DNS zone removed`,
      description: $localize`:@@webhookEvent-dns_zone-expired-description:A domain that was never delegated and belonged to no service was removed.`,
    },
    'dns_zone.records_left': {
      label: $localize`:@@webhookEvent-dns_zone-records_left-label:DNS records left`,
      description: $localize`:@@webhookEvent-dns_zone-records_left-description:Records of an ended service could not be deleted in a domain of the customer's own DNS account.`,
    },
    'customer_dns_account.created': {
      label: $localize`:@@webhookEvent-customer_dns_account-created-label:Customer DNS account added`,
      description: $localize`:@@webhookEvent-customer_dns_account-created-description:A customer added their own account at a DNS provider.`,
    },
    'customer_dns_account.updated': {
      label: $localize`:@@webhookEvent-customer_dns_account-updated-label:Customer DNS account updated`,
      description: $localize`:@@webhookEvent-customer_dns_account-updated-description:The name, credentials or availability of a customer DNS account were changed.`,
    },
    'customer_dns_account.deleted': {
      label: $localize`:@@webhookEvent-customer_dns_account-deleted-label:Customer DNS account deleted`,
      description: $localize`:@@webhookEvent-customer_dns_account-deleted-description:A customer DNS account was removed.`,
    },
    'customer_cloud_account.locked': {
      label: $localize`:@@webhookEvent-customer_cloud_account-locked-label:Customer cloud account locked`,
      description: $localize`:@@webhookEvent-customer_cloud_account-locked-description:Staff locked a customer cloud account.`,
    },
    'customer_cloud_account.unlocked': {
      label: $localize`:@@webhookEvent-customer_cloud_account-unlocked-label:Customer cloud account unlocked`,
      description: $localize`:@@webhookEvent-customer_cloud_account-unlocked-description:Staff unlocked a customer cloud account.`,
    },
    'customer_dns_account.locked': {
      label: $localize`:@@webhookEvent-customer_dns_account-locked-label:Customer DNS account locked`,
      description: $localize`:@@webhookEvent-customer_dns_account-locked-description:Staff locked a customer DNS account.`,
    },
    'customer_dns_account.unlocked': {
      label: $localize`:@@webhookEvent-customer_dns_account-unlocked-label:Customer DNS account unlocked`,
      description: $localize`:@@webhookEvent-customer_dns_account-unlocked-description:Staff unlocked a customer DNS account.`,
    },
    'customer_dns_account.verified': {
      label: $localize`:@@webhookEvent-customer_dns_account-verified-label:Customer DNS account verified`,
      description: $localize`:@@webhookEvent-customer_dns_account-verified-description:The credentials of a customer DNS account work.`,
    },
    'customer_dns_account.verification_failed': {
      label: $localize`:@@webhookEvent-customer_dns_account-verification_failed-label:Customer DNS account rejected`,
      description: $localize`:@@webhookEvent-customer_dns_account-verification_failed-description:The provider rejected the credentials of a customer DNS account.`,
    },
    'dunning_case.charges_waived': {
      label: $localize`:@@webhookEvent-dunning_case-charges_waived-label:Dunning charges waived`,
      description: $localize`:@@webhookEvent-dunning_case-charges_waived-description:The dunning fees and interest of a dunning case were waived.`,
    },
    'dunning_case.closed': {
      label: $localize`:@@webhookEvent-dunning_case-closed-label:Dunning case closed`,
      description: $localize`:@@webhookEvent-dunning_case-closed-description:A dunning case was closed, for example because the invoice was paid.`,
    },
    'dunning_case.paused': {
      label: $localize`:@@webhookEvent-dunning_case-paused-label:Dunning case paused`,
      description: $localize`:@@webhookEvent-dunning_case-paused-description:A dunning case was paused, so no further dunning notices are issued for now.`,
    },
    'dunning_case.resumed': {
      label: $localize`:@@webhookEvent-dunning_case-resumed-label:Dunning case resumed`,
      description: $localize`:@@webhookEvent-dunning_case-resumed-description:A paused dunning case was resumed.`,
    },
    'dunning_level.updated': {
      label: $localize`:@@webhookEvent-dunning_level-updated-label:Dunning levels updated`,
      description: $localize`:@@webhookEvent-dunning_level-updated-description:The dunning levels were saved or reset to their defaults.`,
    },
    'dunning_notice.issued': {
      label: $localize`:@@webhookEvent-dunning_notice-issued-label:Dunning notice issued`,
      description: $localize`:@@webhookEvent-dunning_notice-issued-description:A dunning notice was issued for an overdue invoice.`,
    },
    'dunning_notice.sent': {
      label: $localize`:@@webhookEvent-dunning_notice-sent-label:Dunning notice sent`,
      description: $localize`:@@webhookEvent-dunning_notice-sent-description:A dunning notice was sent to the customer.`,
    },
    'employee_profile.created': {
      label: $localize`:@@webhookEvent-employee_profile-created-label:Employee profile created`,
      description: $localize`:@@webhookEvent-employee_profile-created-description:Sent when an employee profile is created for an admin or manager account.`,
    },
    'employee_profile.custom_data_added': {
      label: $localize`:@@webhookEvent-employee_profile-custom_data_added-label:Employee custom data added`,
      description: $localize`:@@webhookEvent-employee_profile-custom_data_added-description:Sent when a custom data entry is added to an employee profile.`,
    },
    'employee_profile.custom_data_deleted': {
      label: $localize`:@@webhookEvent-employee_profile-custom_data_deleted-label:Employee custom data deleted`,
      description: $localize`:@@webhookEvent-employee_profile-custom_data_deleted-description:Sent when a custom data entry is deleted from an employee profile.`,
    },
    'employee_profile.custom_data_updated': {
      label: $localize`:@@webhookEvent-employee_profile-custom_data_updated-label:Employee custom data updated`,
      description: $localize`:@@webhookEvent-employee_profile-custom_data_updated-description:Sent when a custom data entry of an employee profile is changed.`,
    },
    'employee_profile.deleted': {
      label: $localize`:@@webhookEvent-employee_profile-deleted-label:Employee profile deleted`,
      description: $localize`:@@webhookEvent-employee_profile-deleted-description:Sent when an employee profile is deleted.`,
    },
    'employee_profile.updated': {
      label: $localize`:@@webhookEvent-employee_profile-updated-label:Employee profile updated`,
      description: $localize`:@@webhookEvent-employee_profile-updated-description:Sent when the details of an employee profile are changed.`,
    },
    'file.created': {
      label: $localize`:@@webhookEvent-file-created-label:File created`,
      description: $localize`:@@webhookEvent-file-created-description:A file was uploaded or generated and stored.`,
    },
    'inventory_lending.created': {
      label: $localize`:@@webhookEvent-inventory_lending-created-label:Lending created`,
      description: $localize`:@@webhookEvent-inventory_lending-created-description:An inventory article was lent out.`,
    },
    'inventory_lending.returned': {
      label: $localize`:@@webhookEvent-inventory_lending-returned-label:Lending returned`,
      description: $localize`:@@webhookEvent-inventory_lending-returned-description:A lent inventory article was returned.`,
    },
    'inventory_movement.created': {
      label: $localize`:@@webhookEvent-inventory_movement-created-label:Inventory movement created`,
      description: $localize`:@@webhookEvent-inventory_movement-created-description:A stock movement of an inventory article was recorded.`,
    },
    'invoice.created': {
      label: $localize`:@@webhookEvent-invoice-created-label:Invoice created`,
      description: $localize`:@@webhookEvent-invoice-created-description:An invoice was created as a draft.`,
    },
    'invoice.credited': {
      label: $localize`:@@webhookEvent-invoice-credited-label:Invoice credited`,
      description: $localize`:@@webhookEvent-invoice-credited-description:An invoice was settled by a credit instead of a payment.`,
    },
    'invoice.deleted': {
      label: $localize`:@@webhookEvent-invoice-deleted-label:Invoice deleted`,
      description: $localize`:@@webhookEvent-invoice-deleted-description:A draft invoice was deleted.`,
    },
    'invoice.issued': {
      label: $localize`:@@webhookEvent-invoice-issued-label:Invoice issued`,
      description: $localize`:@@webhookEvent-invoice-issued-description:An invoice was issued with its final number and document.`,
    },
    'invoice.overdue': {
      label: $localize`:@@webhookEvent-invoice-overdue-label:Invoice overdue`,
      description: $localize`:@@webhookEvent-invoice-overdue-description:An issued invoice passed its due date without being paid.`,
    },
    'invoice.paid': {
      label: $localize`:@@webhookEvent-invoice-paid-label:Invoice paid`,
      description: $localize`:@@webhookEvent-invoice-paid-description:An invoice was fully paid.`,
    },
    'invoice.refunded': {
      label: $localize`:@@webhookEvent-invoice-refunded-label:Invoice refunded`,
      description: $localize`:@@webhookEvent-invoice-refunded-description:A payment of an invoice was refunded to the customer.`,
    },
    'invoice.sent': {
      label: $localize`:@@webhookEvent-invoice-sent-label:Invoice sent`,
      description: $localize`:@@webhookEvent-invoice-sent-description:An invoice or credit note was sent to the customer.`,
    },
    'invoice.settlement_recorded': {
      label: $localize`:@@webhookEvent-invoice-settlement_recorded-label:Invoice settlement recorded`,
      description: $localize`:@@webhookEvent-invoice-settlement_recorded-description:A payment, credit or write-off was recorded on an invoice.`,
    },
    'invoice.tax_mode_applied': {
      label: $localize`:@@webhookEvent-invoice-tax_mode_applied-label:Invoice tax mode applied`,
      description: $localize`:@@webhookEvent-invoice-tax_mode_applied-description:An invoice was issued with a special tax treatment, such as reverse charge or OSS.`,
    },
    'invoice.unpaid': {
      label: $localize`:@@webhookEvent-invoice-unpaid-label:Invoice unpaid`,
      description: $localize`:@@webhookEvent-invoice-unpaid-description:A settled invoice became open again, for example after a payment was reversed.`,
    },
    'invoice.updated': {
      label: $localize`:@@webhookEvent-invoice-updated-label:Invoice updated`,
      description: $localize`:@@webhookEvent-invoice-updated-description:A draft invoice was changed.`,
    },
    'invoice.voided': {
      label: $localize`:@@webhookEvent-invoice-voided-label:Invoice voided`,
      description: $localize`:@@webhookEvent-invoice-voided-description:An issued invoice was voided.`,
    },
    'invoice.written_off': {
      label: $localize`:@@webhookEvent-invoice-written_off-label:Invoice written off`,
      description: $localize`:@@webhookEvent-invoice-written_off-description:The open amount of an invoice was written off as uncollectible.`,
    },
    'letter.action_required': {
      label: $localize`:@@webhookEvent-letter-action_required-label:Letter needs action`,
      description: $localize`:@@webhookEvent-letter-action_required-description:A postal letter cannot proceed until an issue with it is resolved.`,
    },
    'letter.canceled': {
      label: $localize`:@@webhookEvent-letter-canceled-label:Letter canceled`,
      description: $localize`:@@webhookEvent-letter-canceled-description:A postal letter was canceled before it was sent.`,
    },
    'letter.delivered': {
      label: $localize`:@@webhookEvent-letter-delivered-label:Letter delivered`,
      description: $localize`:@@webhookEvent-letter-delivered-description:A postal letter was delivered to the recipient.`,
    },
    'letter.sent': {
      label: $localize`:@@webhookEvent-letter-sent-label:Letter sent`,
      description: $localize`:@@webhookEvent-letter-sent-description:A postal letter was printed and handed over to the postal service.`,
    },
    'letter.submitted': {
      label: $localize`:@@webhookEvent-letter-submitted-label:Letter submitted`,
      description: $localize`:@@webhookEvent-letter-submitted-description:A postal letter was submitted to the letter service.`,
    },
    'letter.undeliverable': {
      label: $localize`:@@webhookEvent-letter-undeliverable-label:Letter undeliverable`,
      description: $localize`:@@webhookEvent-letter-undeliverable-description:A postal letter could not be delivered to the recipient.`,
    },
    'meter.created': {
      label: $localize`:@@webhookEvent-meter-created-label:Meter created`,
      description: $localize`:@@webhookEvent-meter-created-description:A usage meter was added to the catalog.`,
    },
    'meter.deleted': {
      label: $localize`:@@webhookEvent-meter-deleted-label:Meter deleted`,
      description: $localize`:@@webhookEvent-meter-deleted-description:A usage meter was removed from the catalog.`,
    },
    'meter.updated': {
      label: $localize`:@@webhookEvent-meter-updated-label:Meter updated`,
      description: $localize`:@@webhookEvent-meter-updated-description:A usage meter in the catalog was changed.`,
    },
    'milestone.created': {
      label: $localize`:@@webhookEvent-milestone-created-label:Milestone created`,
      description: $localize`:@@webhookEvent-milestone-created-description:A milestone was added to a project.`,
    },
    'milestone.deleted': {
      label: $localize`:@@webhookEvent-milestone-deleted-label:Milestone deleted`,
      description: $localize`:@@webhookEvent-milestone-deleted-description:A milestone was removed from a project.`,
    },
    'milestone.updated': {
      label: $localize`:@@webhookEvent-milestone-updated-label:Milestone updated`,
      description: $localize`:@@webhookEvent-milestone-updated-description:A milestone of a project was changed.`,
    },
    'offer.accepted': {
      label: $localize`:@@webhookEvent-offer-accepted-label:Offer accepted`,
      description: $localize`:@@webhookEvent-offer-accepted-description:An offer was accepted by the customer.`,
    },
    'offer.archived': {
      label: $localize`:@@webhookEvent-offer-archived-label:Offer archived`,
      description: $localize`:@@webhookEvent-offer-archived-description:An offer was archived.`,
    },
    'offer.created': {
      label: $localize`:@@webhookEvent-offer-created-label:Offer created`,
      description: $localize`:@@webhookEvent-offer-created-description:An offer was created.`,
    },
    'offer.declined': {
      label: $localize`:@@webhookEvent-offer-declined-label:Offer declined`,
      description: $localize`:@@webhookEvent-offer-declined-description:An offer was declined.`,
    },
    'offer.deleted': {
      label: $localize`:@@webhookEvent-offer-deleted-label:Offer deleted`,
      description: $localize`:@@webhookEvent-offer-deleted-description:An offer was deleted.`,
    },
    'offer.expired': {
      label: $localize`:@@webhookEvent-offer-expired-label:Offer expired`,
      description: $localize`:@@webhookEvent-offer-expired-description:A sent offer expired without an answer.`,
    },
    'offer.confirmation.sent': {
      label: $localize`:@@webhookEvent-offer-confirmation-sent-label:Order confirmation sent`,
      description: $localize`:@@webhookEvent-offer-confirmation-sent-description:The order confirmation of an accepted offer was sent to the customer.`,
    },
    'offer.invoice.held': {
      label: $localize`:@@webhookEvent-offer-invoice-held-label:Offer invoice held`,
      description: $localize`:@@webhookEvent-offer-invoice-held-description:The invoice of an accepted offer is held as a draft until its release date or until an admin issues it.`,
    },
    'offer.invoice.released': {
      label: $localize`:@@webhookEvent-offer-invoice-released-label:Offer invoice issued`,
      description: $localize`:@@webhookEvent-offer-invoice-released-description:A held invoice of an accepted offer was issued.`,
    },
    'offer.line.fulfilled': {
      label: $localize`:@@webhookEvent-offer-line-fulfilled-label:Offer line fulfilled`,
      description: $localize`:@@webhookEvent-offer-line-fulfilled-description:A line of an accepted offer was fulfilled, for example by creating its subscription.`,
    },
    'offer.line.fulfillment_failed': {
      label: $localize`:@@webhookEvent-offer-line-fulfillment_failed-label:Offer line fulfillment failed`,
      description: $localize`:@@webhookEvent-offer-line-fulfillment_failed-description:A line of an accepted offer could not be fulfilled.`,
    },
    'offer.revoked': {
      label: $localize`:@@webhookEvent-offer-revoked-label:Offer revoked`,
      description: $localize`:@@webhookEvent-offer-revoked-description:A sent offer was withdrawn and can no longer be accepted.`,
    },
    'offer.sent': {
      label: $localize`:@@webhookEvent-offer-sent-label:Offer sent`,
      description: $localize`:@@webhookEvent-offer-sent-description:An offer was sent to the customer.`,
    },
    'offer.updated': {
      label: $localize`:@@webhookEvent-offer-updated-label:Offer updated`,
      description: $localize`:@@webhookEvent-offer-updated-description:An offer was changed.`,
    },
  };
}
