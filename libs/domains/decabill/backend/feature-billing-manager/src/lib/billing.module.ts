import {
  LiveGateway,
  RevokedUserTokenEntity,
  SocketAuthService,
  UserEntity,
  UserPersonalAccessTokenEntity,
  UsersRepository,
  RevokedUserTokensRepository,
} from '@forepath/identity/backend';
import {
  EMAIL_ATTACHMENT_RESOLVER,
  EmailDeliveriesRepository,
  EmailDeliveryService,
  EmailService,
  EmailTemplateRendererService,
  NOTIFICATIONS_MODULE_OPTIONS,
  type NotificationsModuleOptions,
} from '@forepath/shared/backend';
import {
  DynamicProviderLoaderService,
  registerDynamicProviderMetadata,
  registerDynamicProviders,
} from '@forepath/shared/backend/util-dynamic-provider-registry';
import { FileStorageModule } from '@forepath/shared/backend/util-file-storage';
import { RedisCacheModule } from '@forepath/shared/backend/util-redis-cache';
import { DynamicModule, Module, OnModuleInit } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { TypeOrmModule } from '@nestjs/typeorm';

import { BankStatementParserService } from './accounting/bank-import/bank-statement-parser.service';
import { AdminAccountingAssetsController } from './accounting/controllers/admin-accounting-assets.controller';
import { AdminAccountingBankingController } from './accounting/controllers/admin-accounting-banking.controller';
import { AdminAccountingJournalController } from './accounting/controllers/admin-accounting-journal.controller';
import { AdminAccountingSetupController } from './accounting/controllers/admin-accounting-setup.controller';
import { AdminAccountingVatController } from './accounting/controllers/admin-accounting-vat.controller';
import { AccountingAccountEntity } from './accounting/entities/accounting-account.entity';
import { AccountingBankImportEntity } from './accounting/entities/accounting-bank-import.entity';
import { AccountingBankStatementEntity } from './accounting/entities/accounting-bank-statement.entity';
import { AccountingBankTransactionEntity } from './accounting/entities/accounting-bank-transaction.entity';
import { AccountingChartEntity } from './accounting/entities/accounting-chart.entity';
import { AccountingCsvMappingEntity } from './accounting/entities/accounting-csv-mapping.entity';
import { AccountingEntryLinkEntity } from './accounting/entities/accounting-entry-link.entity';
import { AccountingEntryNumberSequenceEntity } from './accounting/entities/accounting-entry-number-sequence.entity';
import { AccountingFinancialAccountEntity } from './accounting/entities/accounting-financial-account.entity';
import { AccountingFiscalYearEntity } from './accounting/entities/accounting-fiscal-year.entity';
import { AccountingFixedAssetEntity } from './accounting/entities/accounting-fixed-asset.entity';
import { AccountingFxRateEntity } from './accounting/entities/accounting-fx-rate.entity';
import { AccountingJournalEntryEntity } from './accounting/entities/accounting-journal-entry.entity';
import { AccountingJournalLineEntity } from './accounting/entities/accounting-journal-line.entity';
import { AccountingMatchRuleEntity } from './accounting/entities/accounting-match-rule.entity';
import { AccountingPeriodEntity } from './accounting/entities/accounting-period.entity';
import { AccountingPostingIssueEntity } from './accounting/entities/accounting-posting-issue.entity';
import { AccountingTaxCodeEntity } from './accounting/entities/accounting-tax-code.entity';
import { AccountingVatReturnEntity } from './accounting/entities/accounting-vat-return.entity';
import { AccountingDatevLedgerService } from './accounting/exports/accounting-datev-ledger.service';
import { AccountingExportService } from './accounting/exports/accounting-export.service';
import { AccountingEnabledGuard } from './accounting/guards/accounting-enabled.guard';
import { ACCOUNTING_POSTING_PORT } from './accounting/ports/accounting-posting.port';
import { AccountingAdminService } from './accounting/services/accounting-admin.service';
import { AccountingBankImportService } from './accounting/services/accounting-bank-import.service';
import { AccountingBooksCurrencyService } from './accounting/services/accounting-books-currency.service';
import { AccountingCatchUpService } from './accounting/services/accounting-catch-up.service';
import { AccountingChartService } from './accounting/services/accounting-chart.service';
import { AccountingClosingService } from './accounting/services/accounting-closing.service';
import { AccountingConfigService } from './accounting/services/accounting-config.service';
import { AccountingFiscalYearService } from './accounting/services/accounting-fiscal-year.service';
import { AccountingFixedAssetService } from './accounting/services/accounting-fixed-asset.service';
import { AccountingFxClearingService } from './accounting/services/accounting-fx-clearing.service';
import { AccountingFxService } from './accounting/services/accounting-fx.service';
import { AccountingInventoryValuationService } from './accounting/services/accounting-inventory-valuation.service';
import { AccountingJournalService } from './accounting/services/accounting-journal.service';
import { AccountingPostingService } from './accounting/services/accounting-posting.service';
import { AccountingProcessorSyncService } from './accounting/services/accounting-processor-sync.service';
import { AccountingReconciliationService } from './accounting/services/accounting-reconciliation.service';
import { AccountingReferenceService } from './accounting/services/accounting-reference.service';
import { AccountingReportsService } from './accounting/services/accounting-reports.service';
import { AccountingVatReturnService } from './accounting/services/accounting-vat-return.service';
import { BillingActionCenterGateway } from './action-center/billing-action-center.gateway';
import { BillingActionCenterRegistrar } from './action-center/billing-action-center.registrar';
import { BillingCostCentersActionSource } from './action-center/billing-cost-centers.action-source';
import { BillingDeliveryActionSource } from './action-center/billing-delivery.action-source';
import { BillingDocumentsActionSource } from './action-center/billing-documents.action-source';
import { BillingDomainsActionSource } from './action-center/billing-domains.action-source';
import { BillingDunningActionSource } from './action-center/billing-dunning.action-source';
import { BillingOperationsActionSource } from './action-center/billing-operations.action-source';
import { BillingPartnersActionSource } from './action-center/billing-partners.action-source';
import { BillingServicesActionSource } from './action-center/billing-services.action-source';
import { BillingSetupActionSource } from './action-center/billing-setup.action-source';
import { BillingSignaturesActionSource } from './action-center/billing-signatures.action-source';
import { BillingVehiclesActionSource } from './action-center/billing-vehicles.action-source';
import { CartController } from './cart/controllers/cart.controller';
import { CART_ENTITIES } from './cart/entities';
import { CartsRepository } from './cart/repositories/carts.repository';
import { CartPricingService } from './cart/services/cart-pricing.service';
import { CartRealtimeService } from './cart/services/cart-realtime.service';
import { CartService } from './cart/services/cart.service';
import { CheckoutService } from './cart/services/checkout.service';
import { AdminCustomerCloudAccountsController } from './cloud-accounts/controllers/admin-customer-cloud-accounts.controller';
import { CustomerCloudAccountsController } from './cloud-accounts/controllers/customer-cloud-accounts.controller';
import {
  CustomerCloudAccountEntity,
  CustomerCloudAccountServiceTypeEntity,
} from './cloud-accounts/entities/customer-cloud-account.entity';
import { CustomerCloudAccountNoticesService } from './cloud-accounts/services/customer-cloud-account-notices.service';
import { CustomerCloudAccountsService } from './cloud-accounts/services/customer-cloud-accounts.service';
import { CustomerCloudCatalogSettingsService } from './cloud-accounts/services/customer-cloud-catalog-settings.service';
import { CustomerCloudCredentialsService } from './cloud-accounts/services/customer-cloud-credentials.service';
import { PAYMENT_PROCESSOR_INIT } from './constants/payment-processor-init.token';
import { POSTAL_PROVIDER_INIT } from './constants/postal-provider-init.token';
import { AgenstraControllerContributorModule } from './contributors/agenstra-controller/agenstra-controller.contributor.module';
import { AgenstraManagerContributorModule } from './contributors/agenstra-manager/agenstra-manager.contributor.module';
import { AlertManagerContributorModule } from './contributors/alert-manager/alert-manager.contributor.module';
import { AntivirusContributorModule } from './contributors/antivirus/antivirus.contributor.module';
import { AwsContributorModule } from './contributors/aws/aws.contributor.module';
import { AzureContributorModule } from './contributors/azure/azure.contributor.module';
import { BillingContributorHostModule } from './contributors/billing-contributor-host.module';
import { ContainerManagerContributorModule } from './contributors/container-manager/container-manager.contributor.module';
import { DataforestContributorModule } from './contributors/dataforest/dataforest.contributor.module';
import { DecabillBillingContributorModule } from './contributors/decabill-billing/decabill-billing.contributor.module';
import { DigitalOceanContributorModule } from './contributors/digital-ocean/digital-ocean.contributor.module';
import { DnsManagerContributorModule } from './contributors/dns-manager/dns-manager.contributor.module';
import { HetznerContributorModule } from './contributors/hetzner/hetzner.contributor.module';
import { InterconnectContributorModule } from './contributors/interconnect/interconnect.contributor.module';
import { LinodeContributorModule } from './contributors/linode/linode.contributor.module';
import { NetworkManagerContributorModule } from './contributors/network-manager/network-manager.contributor.module';
import { UpdateManagerContributorModule } from './contributors/update-manager/update-manager.contributor.module';
import { VultrContributorModule } from './contributors/vultr/vultr.contributor.module';
import { AddonsController } from './controllers/addons.controller';
import { AdminActionCenterController } from './controllers/admin-action-center.controller';
import { AdminBackordersController } from './controllers/admin-backorders.controller';
import { AdminBillingSettingsController } from './controllers/admin-billing-settings.controller';
import { AdminBillingController } from './controllers/admin-billing.controller';
import { AdminCatalogPricesController } from './controllers/admin-catalog-prices.controller';
import { AdminCustomerAutoBillingController } from './controllers/admin-customer-auto-billing.controller';
import { AdminCustomerProfilesController } from './controllers/admin-customer-profiles.controller';
import { AdminCustomerReferencesController } from './controllers/admin-customer-references.controller';
import { AdminDatevExportsController } from './controllers/admin-datev-exports.controller';
import { AdminEmployeeProfilesController } from './controllers/admin-employee-profiles.controller';
import { AdminExchangeRatesController } from './controllers/admin-exchange-rates.controller';
import { AdminFileManagerController } from './controllers/admin-file-manager.controller';
import { AdminOverviewController } from './controllers/admin-overview.controller';
import { AdminPromotionsController } from './controllers/admin-promotions.controller';
import { AdminSubscriptionItemsController } from './controllers/admin-subscription-items.controller';
import { AdminSubscriptionMetersController } from './controllers/admin-subscription-meters.controller';
import { AdminSubscriptionReferencesController } from './controllers/admin-subscription-references.controller';
import { AdminSupplierInvoicesController } from './controllers/admin-supplier-invoices.controller';
import { AdminSupplierProfilesController } from './controllers/admin-supplier-profiles.controller';
import { AdminUsageController } from './controllers/admin-usage.controller';
import { AvailabilityController } from './controllers/availability.controller';
import { BackordersController } from './controllers/backorders.controller';
import { ContributorNavigationController } from './controllers/contributor-navigation.controller';
import { CustomerAutoBillingController } from './controllers/customer-auto-billing.controller';
import { CustomerProfilesController } from './controllers/customer-profiles.controller';
import { CustomerReferencesController } from './controllers/customer-references.controller';
import { EmployeeProfileController } from './controllers/employee-profile.controller';
import { IntegratedStacksController } from './controllers/integrated-stacks.controller';
import { InvoicesController } from './controllers/invoices.controller';
import { MetersController } from './controllers/meters.controller';
import { PaymentsWebhookController } from './controllers/payments-webhook.controller';
import { PostalWebhookController } from './controllers/postal-webhook.controller';
import { PricingController } from './controllers/pricing.controller';
import { PromotionsController } from './controllers/promotions.controller';
import { PublicDomainEndingsController } from './controllers/public-domain-endings.controller';
import { PublicExchangeRatesController } from './controllers/public-exchange-rates.controller';
import { PublicPlanBuilderController } from './controllers/public-plan-builder.controller';
import { PublicScriptPayloadsController } from './controllers/public-script-payloads.controller';
import { PublicServicePlanOfferingsController } from './controllers/public-service-plan-offerings.controller';
import { PublicWithdrawalController } from './controllers/public-withdrawal.controller';
import { ScriptsController } from './controllers/scripts.controller';
import { ServicePlanPricesController } from './controllers/service-plan-prices.controller';
import { ServicePlansController } from './controllers/service-plans.controller';
import { ServiceTypesController } from './controllers/service-types.controller';
import { SubscriptionItemsController } from './controllers/subscription-items.controller';
import { SubscriptionsController } from './controllers/subscriptions.controller';
import { UsageController } from './controllers/usage.controller';
import { AdminCostCentersController } from './cost-centers/controllers/admin-cost-centers.controller';
import { CostCenterAllocationKeyEntity } from './cost-centers/entities/cost-center-allocation-key.entity';
import { CostCenterAllocationRunEntity } from './cost-centers/entities/cost-center-allocation-run.entity';
import { CostCenterAssignmentEntity } from './cost-centers/entities/cost-center-assignment.entity';
import { CostCenterBookingEntity } from './cost-centers/entities/cost-center-booking.entity';
import { CostCenterBudgetEntity } from './cost-centers/entities/cost-center-budget.entity';
import { CostCenterSourceStateEntity } from './cost-centers/entities/cost-center-source-state.entity';
import { CostCenterEntity } from './cost-centers/entities/cost-center.entity';
import { CostCenterAllocationService } from './cost-centers/services/cost-center-allocation.service';
import { CostCenterLedgerService } from './cost-centers/services/cost-center-ledger.service';
import { CostCenterResolverService } from './cost-centers/services/cost-center-resolver.service';
import { CostCentersAdminService } from './cost-centers/services/cost-centers-admin.service';
import { CustomerAccountStandingController } from './customer-account-standing/customer-account-standing.controller';
import { CustomerAccountStandingService } from './customer-account-standing/customer-account-standing.service';
import { CustomerAccountTasksSource } from './customer-tasks/customer-account-tasks.source';
import { CustomerServiceTasksSource } from './customer-tasks/customer-service-tasks.source';
import { CustomerTaskChecksRepository } from './customer-tasks/customer-task-checks.repository';
import { CustomerTasksController } from './customer-tasks/customer-tasks.controller';
import { CustomerTasksService } from './customer-tasks/customer-tasks.service';
import { AdminCustomerDnsAccountsController } from './dns/controllers/admin-customer-dns-accounts.controller';
import { AdminDnsZonesController } from './dns/controllers/admin-dns-zones.controller';
import { CustomerDnsAccountsController } from './dns/controllers/customer-dns-accounts.controller';
import { CustomerDnsAccountEntity } from './dns/entities/customer-dns-account.entity';
import { DnsZoneGrantEntity } from './dns/entities/dns-zone-grant.entity';
import { DnsZoneEntity } from './dns/entities/dns-zone.entity';
import { ServicePlanDnsZoneEntity } from './dns/entities/service-plan-dns-zone.entity';
import { CloudflareDnsProvider } from './dns/providers/cloudflare-dns.provider';
import { DNS_PROVIDER_INIT } from './dns/providers/dns-provider-init.token';
import { DnsProviderFactory } from './dns/providers/dns-provider.factory';
import type { DnsProvider } from './dns/providers/dns-provider.interface';
import { DnsZoneGrantsRepository } from './dns/repositories/dns-zone-grants.repository';
import { DnsZonesRepository } from './dns/repositories/dns-zones.repository';
import { ServicePlanDnsZonesRepository } from './dns/repositories/service-plan-dns-zones.repository';
import { CustomerDnsAccountsService } from './dns/services/customer-dns-accounts.service';
import { DnsZonesService } from './dns/services/dns-zones.service';
import { LeasedHostnameDnsService } from './dns/services/leased-hostname-dns.service';
import { ServiceHostnameDnsService } from './dns/services/service-hostname-dns.service';
import { DOCUMENT_CONTROLLERS, DOCUMENT_PROVIDERS } from './documents/documents.providers';
import { DocumentBuildingBlockVersionEntity } from './documents/entities/document-building-block-version.entity';
import { DocumentBuildingBlockEntity } from './documents/entities/document-building-block.entity';
import { DocumentEventEntity } from './documents/entities/document-event.entity';
import { DocumentFieldEntity } from './documents/entities/document-field.entity';
import { DocumentLinkEntity } from './documents/entities/document-link.entity';
import { DocumentNumberSequenceEntity } from './documents/entities/document-number-sequence.entity';
import { DocumentPartyEntity } from './documents/entities/document-party.entity';
import { DocumentSignatureEntity } from './documents/entities/document-signature.entity';
import { DocumentTemplateVersionEntity } from './documents/entities/document-template-version.entity';
import { DocumentTemplateEntity } from './documents/entities/document-template.entity';
import { DocumentEntity } from './documents/entities/document.entity';
import { ExternalSignerEntity } from './documents/entities/external-signer.entity';
import { DocumentCompletionJobHandler } from './documents/services/document-completion.job-handler';
import { DocumentExpirationJobHandler } from './documents/services/document-expiration.job-handler';
import { DocumentRemindersJobHandler } from './documents/services/document-reminders.job-handler';
import { COLLECTION_PROVIDER_INIT } from './dunning/collection-providers/collection-provider-init.token';
import { CollectionProviderFactory } from './dunning/collection-providers/collection-provider.factory';
import type { CollectionProvider } from './dunning/collection-providers/collection-provider.interface';
import { ManualCollectionProvider } from './dunning/collection-providers/providers/manual-collection.provider';
import { AdminCollectionController } from './dunning/controllers/admin-collection.controller';
import { AdminDunningController } from './dunning/controllers/admin-dunning.controller';
import { CollectionWebhookController } from './dunning/controllers/collection-webhook.controller';
import { DunningCustomerController } from './dunning/controllers/dunning-customer.controller';
import { DUNNING_ENQUEUE } from './dunning/dunning-enqueue.token';
import { CollectionCaseEventEntity } from './dunning/entities/collection-case-event.entity';
import { CollectionCaseEntity } from './dunning/entities/collection-case.entity';
import { DunningCaseEntity } from './dunning/entities/dunning-case.entity';
import { DunningLevelEntity } from './dunning/entities/dunning-level.entity';
import { DunningNoticeEntity } from './dunning/entities/dunning-notice.entity';
import {
  CollectionCasesRepository,
  DunningCasesRepository,
  DunningLevelsRepository,
  DunningNoticesRepository,
  DunningNumberSequencesRepository,
} from './dunning/repositories/dunning.repositories';
import { CollectionService } from './dunning/services/collection.service';
import { DunningAmountDueService } from './dunning/services/dunning-amount-due.service';
import { DunningCaseStore } from './dunning/services/dunning-case-store.service';
import { DunningChargesService } from './dunning/services/dunning-charges.service';
import { DunningConfigService } from './dunning/services/dunning-config.service';
import { DunningDocumentsService } from './dunning/services/dunning-documents.service';
import { DunningLevelsService } from './dunning/services/dunning-levels.service';
import { DunningOrderGateService } from './dunning/services/dunning-order-gate.service';
import { DunningSettlementListener } from './dunning/services/dunning-settlement.listener';
import { DunningStatisticsService } from './dunning/services/dunning-statistics.service';
import { DunningViewService } from './dunning/services/dunning-view.service';
import { DunningService } from './dunning/services/dunning.service';
import { BillingEmailAttachmentResolver } from './email/billing-email-attachment.resolver';
import { BillingEmailPublisher } from './email/billing-email.publisher';
import { AddonMeterEntity } from './entities/addon-meter.entity';
import { AddonEntity } from './entities/addon.entity';
import { AvailabilitySnapshotEntity } from './entities/availability-snapshot.entity';
import { BackorderEntity } from './entities/backorder.entity';
import { BillingAuditLogEntity } from './entities/billing-audit-log.entity';
import { BillingSettingsOverrideEntity } from './entities/billing-settings-override.entity';
import { CatalogPriceEntity } from './entities/catalog-price.entity';
import { ContributorJobRunEntity } from './entities/contributor-job-run.entity';
import { CustomerNumberSequenceEntity } from './entities/customer-number-sequence.entity';
import { CustomerProfileEntity } from './entities/customer-profile.entity';
import { CustomerReferenceEntity } from './entities/customer-reference.entity';
import { DatevCreditorAccountEntity } from './entities/datev-creditor-account.entity';
import { DatevDebtorAccountEntity } from './entities/datev-debtor-account.entity';
import { DatevExportEntity } from './entities/datev-export.entity';
import { DocumentSettlementEntity } from './entities/document-settlement.entity';
import { EmployeeNumberSequenceEntity } from './entities/employee-number-sequence.entity';
import { EmployeeProfileEntity } from './entities/employee-profile.entity';
import { InvoiceCreditDocumentEntity } from './entities/invoice-credit-document.entity';
import { InvoiceLineItemEntity } from './entities/invoice-line-item.entity';
import { InvoiceNumberSequenceEntity } from './entities/invoice-number-sequence.entity';
import { InvoicePromotionApplicationEntity } from './entities/invoice-promotion-application.entity';
import { InvoiceVoidDocumentEntity } from './entities/invoice-void-document.entity';
import { InvoiceEntity } from './entities/invoice.entity';
import { MeterEntity } from './entities/meter.entity';
import { OpenPositionEntity } from './entities/open-position.entity';
import { OssThresholdLedgerEntity } from './entities/oss-threshold-ledger.entity';
import { PaymentAttemptEntity } from './entities/payment-attempt.entity';
import { PaymentRefundEntity } from './entities/payment-refund.entity';
import { PaymentWebhookEventEntity } from './entities/payment-webhook-event.entity';
import { PostalLetterEntity } from './entities/postal-letter.entity';
import { PromotionRedemptionEntity } from './entities/promotion-redemption.entity';
import { PromotionEntity } from './entities/promotion.entity';
import { ProviderPriceSnapshotEntity } from './entities/provider-price-snapshot.entity';
import { PublicWithdrawalRequestEntity } from './entities/public-withdrawal-request.entity';
import { ReferenceDocumentEntity } from './entities/reference-document.entity';
import { ReservedHostnameEntity } from './entities/reserved-hostname.entity';
import { ScriptPayloadEntity } from './entities/script-payload.entity';
import { ScriptEntity } from './entities/script.entity';
import { ServicePlanMeterEntity } from './entities/service-plan-meter.entity';
import { ServicePlanPriceVariantEntity } from './entities/service-plan-price-variant.entity';
import { ServicePlanEntity } from './entities/service-plan.entity';
import { ServiceTypeMeterEntity } from './entities/service-type-meter.entity';
import { ServiceTypeEntity } from './entities/service-type.entity';
import { StoredFileEntity } from './entities/stored-file.entity';
import { SubscriptionAddonEntity } from './entities/subscription-addon.entity';
import { SubscriptionConfigChangeEntity } from './entities/subscription-config-change.entity';
import { SubscriptionItemEntity } from './entities/subscription-item.entity';
import { SubscriptionNumberSequenceEntity } from './entities/subscription-number-sequence.entity';
import { SubscriptionEntity } from './entities/subscription.entity';
import { SupplierContractEntity } from './entities/supplier-contract.entity';
import { SupplierInvoiceLineItemEntity } from './entities/supplier-invoice-line-item.entity';
import { SupplierInvoiceNumberSequenceEntity } from './entities/supplier-invoice-number-sequence.entity';
import { SupplierInvoiceEntity } from './entities/supplier-invoice.entity';
import { SupplierNumberSequenceEntity } from './entities/supplier-number-sequence.entity';
import { SupplierProfileEntity } from './entities/supplier-profile.entity';
import { UsageRecordEntity } from './entities/usage-record.entity';
import { BillingMeterRealtimeService } from './gateways/billing-meter-realtime.service';
import { BillingStatusGateway } from './gateways/billing-status.gateway';
import { DatevExportEnabledGuard } from './guards/datev-export-enabled.guard';
import { TenantUserGuard } from './guards/tenant-user.guard';
import { AdminInventoryArticleImagesController } from './inventory/controllers/admin-inventory-article-images.controller';
import { AdminInventoryArticlesController } from './inventory/controllers/admin-inventory-articles.controller';
import { AdminInventoryLabelsController } from './inventory/controllers/admin-inventory-labels.controller';
import { AdminInventoryLendingsController } from './inventory/controllers/admin-inventory-lendings.controller';
import { AdminInventoryLocationsController } from './inventory/controllers/admin-inventory-locations.controller';
import { AdminInventoryMovementsController } from './inventory/controllers/admin-inventory-movements.controller';
import { AdminInventorySerialUnitsController } from './inventory/controllers/admin-inventory-serial-units.controller';
import { AdminInventoryWithdrawalRequestsController } from './inventory/controllers/admin-inventory-withdrawal-requests.controller';
import { InventoryArticleEntity } from './inventory/entities/inventory-article.entity';
import { InventoryCompartmentEntity } from './inventory/entities/inventory-compartment.entity';
import { InventoryLendingEntity } from './inventory/entities/inventory-lending.entity';
import { InventoryMovementEntity } from './inventory/entities/inventory-movement.entity';
import { InventoryNumberSequenceEntity } from './inventory/entities/inventory-number-sequence.entity';
import { InventorySerialUnitEntity } from './inventory/entities/inventory-serial-unit.entity';
import { InventoryStockEntity } from './inventory/entities/inventory-stock.entity';
import { InventoryWarehouseEntity } from './inventory/entities/inventory-warehouse.entity';
import { InventoryWithdrawalRequestEntity } from './inventory/entities/inventory-withdrawal-request.entity';
import { InventoryGateway } from './inventory/gateways/inventory.gateway';
import { InventoryArticlesRepository } from './inventory/repositories/inventory-articles.repository';
import { InventoryCompartmentsRepository } from './inventory/repositories/inventory-compartments.repository';
import { InventoryLendingsRepository } from './inventory/repositories/inventory-lendings.repository';
import { InventoryMovementsRepository } from './inventory/repositories/inventory-movements.repository';
import { InventoryNumberSequencesRepository } from './inventory/repositories/inventory-number-sequences.repository';
import { InventorySerialUnitsRepository } from './inventory/repositories/inventory-serial-units.repository';
import { InventoryStockRepository } from './inventory/repositories/inventory-stock.repository';
import { InventoryWarehousesRepository } from './inventory/repositories/inventory-warehouses.repository';
import { InventoryWithdrawalRequestsRepository } from './inventory/repositories/inventory-withdrawal-requests.repository';
import { InventoryArticleImagesService } from './inventory/services/inventory-article-images.service';
import { InventoryArticlesService } from './inventory/services/inventory-articles.service';
import { InventoryLabelsService } from './inventory/services/inventory-labels.service';
import { InventoryLendingsService } from './inventory/services/inventory-lendings.service';
import { InventoryLocationsService } from './inventory/services/inventory-locations.service';
import { InventoryMovementPdfService } from './inventory/services/inventory-movement-pdf.service';
import { InventoryMovementsService } from './inventory/services/inventory-movements.service';
import { INVENTORY_VALUATION_HOOK } from './inventory/services/inventory-movements.service';
import { InventoryRealtimeNotifier } from './inventory/services/inventory-realtime-notifier.service';
import { InventoryRealtimeService } from './inventory/services/inventory-realtime.service';
import { InventorySerialUnitsService } from './inventory/services/inventory-serial-units.service';
import { InventoryWithdrawalRequestsService } from './inventory/services/inventory-withdrawal-requests.service';
import { ServiceLifecycleHandlerService } from './lifecycle/services/service-lifecycle-handler.service';
import { AddonMetricSampleEntity } from './metrics/addon-metric-sample.entity';
import { AddonMetricSamplesRepository } from './metrics/addon-metric-samples.repository';
import { AddonMetricsCollectorService } from './metrics/addon-metrics-collector.service';
import { AdminServiceMetricsController, ServiceMetricsController } from './metrics/service-metrics.controller';
import { ServiceMetricsService } from './metrics/service-metrics.service';
import { AddonOfferingModule } from './modules/addon-offering.module';
import { billingActionCenterModule } from './modules/billing-action-center.module';
import { BillingIdentityEmailBridgeModule } from './modules/billing-identity-email-bridge.module';
import { BillingIdentityNotificationBridgeModule } from './modules/billing-identity-notification-bridge.module';
import { billingInAppNotificationsModule, billingLiveModule } from './modules/billing-in-app-notifications.module';
import { BillingUpdatesModule } from './modules/billing-updates.module';
import { AdminNodeAgentsController, NodeAgentController } from './node-agents/controllers/node-agents.controller';
import { PublicNodeAgentController } from './node-agents/controllers/public-node-agent.controller';
import { NodeActionEntity } from './node-agents/entities/node-action.entity';
import { NodeAgentMetricSampleEntity } from './node-agents/entities/node-agent-metric-sample.entity';
import { NodeAgentServerKeyEntity } from './node-agents/entities/node-agent-server-key.entity';
import { NodeAgentEntity } from './node-agents/entities/node-agent.entity';
import { NodeAgentGateway } from './node-agents/node-agent.gateway';
import { NodeActionsRepository } from './node-agents/repositories/node-actions.repository';
import {
  NodeAgentMetricSamplesRepository,
  NodeAgentServerKeysRepository,
} from './node-agents/repositories/node-agent-misc.repositories';
import { NodeAgentsRepository } from './node-agents/repositories/node-agents.repository';
import { NodeActionsService } from './node-agents/services/node-actions.service';
import { NodeAgentAdminService } from './node-agents/services/node-agent-admin.service';
import { NodeAgentBundleService } from './node-agents/services/node-agent-bundle.service';
import { NodeAgentBusService } from './node-agents/services/node-agent-bus.service';
import { NodeAgentEnrollmentService } from './node-agents/services/node-agent-enrollment.service';
import { NodeAgentInstallerService } from './node-agents/services/node-agent-installer.service';
import { NodeAgentMaintenanceJobHandler } from './node-agents/services/node-agent-maintenance.job-handler';
import { NodeAgentServerKeyService } from './node-agents/services/node-agent-server-key.service';
import { NodeAgentSessionsService } from './node-agents/services/node-agent-sessions.service';
import { NodeAgentTransportService } from './node-agents/services/node-agent-transport.service';
import { BillingInAppNotificationRegistrar } from './notifications/billing-in-app-notification.registrar';
import { BillingInAppRecipientsModule } from './notifications/billing-in-app-recipients.resolver';
import { BillingNotificationsGateway } from './notifications/billing-notifications.gateway';
import { BillingInAppNotificationsController } from './notifications/history/billing-in-app-notifications.controller';
import { UserNotificationPreferenceEntity } from './notifications/preferences/user-notification-preference.entity';
import { UserNotificationPreferencesController } from './notifications/preferences/user-notification-preferences.controller';
import { UserNotificationPreferencesRepository } from './notifications/preferences/user-notification-preferences.repository';
import { AdminOffersController } from './offers/controllers/admin-offers.controller';
import { OffersController } from './offers/controllers/offers.controller';
import { OfferLineItemEntity } from './offers/entities/offer-line-item.entity';
import { OfferNumberSequenceEntity } from './offers/entities/offer-number-sequence.entity';
import { OfferEntity } from './offers/entities/offer.entity';
import { OfferLineItemsRepository } from './offers/repositories/offer-line-items.repository';
import { OfferNumberSequencesRepository } from './offers/repositories/offer-number-sequences.repository';
import { OffersRepository } from './offers/repositories/offers.repository';
import { OfferArchiveService } from './offers/services/offer-archive.service';
import { OfferConfirmationService } from './offers/services/offer-confirmation.service';
import { OfferExpirationJobHandler } from './offers/services/offer-expiration.job-handler';
import { OfferFulfillmentJobHandler } from './offers/services/offer-fulfillment.job-handler';
import { OfferFulfillmentService } from './offers/services/offer-fulfillment.service';
import { OfferInvoiceReleaseJobHandler } from './offers/services/offer-invoice-release.job-handler';
import { OfferInvoiceReleaseService } from './offers/services/offer-invoice-release.service';
import { OfferInvoicingConfigService } from './offers/services/offer-invoicing-config.service';
import { OfferPdfTemplateService } from './offers/services/offer-pdf-template.service';
import { OfferPdfService } from './offers/services/offer-pdf.service';
import { OfferProfileSummaryService } from './offers/services/offer-profile-summary.service';
import { OfferResponseService } from './offers/services/offer-response.service';
import { OfferStatisticsQueryService } from './offers/services/offer-statistics-query.service';
import { OffersAdminService } from './offers/services/offers-admin.service';
import { OffersCustomerService } from './offers/services/offers-customer.service';
import { SubscriptionOrderPreparationService } from './offers/services/subscription-order-preparation.service';
import { PaymentProcessorFactory } from './payment-processors/payment-processor.factory';
import type { PaymentProcessor } from './payment-processors/payment-processor.interface';
import { StripePaymentProcessor } from './payment-processors/processors/stripe-payment.processor';
import { PostalLetterDocumentService } from './postal-providers/postal-letter-document.service';
import { PostalLetterService } from './postal-providers/postal-letter.service';
import { PostalProviderFactory } from './postal-providers/postal-provider.factory';
import type { PostalProvider } from './postal-providers/postal-provider.interface';
import { PingenPostalProvider } from './postal-providers/providers/pingen-postal.provider';
import { AdminProjectsController } from './projects/controllers/admin-projects.controller';
import { ProjectMilestonesController } from './projects/controllers/project-milestones.controller';
import { ProjectTicketAttachmentsController } from './projects/controllers/project-ticket-attachments.controller';
import { ProjectTicketsController } from './projects/controllers/project-tickets.controller';
import { ProjectTimeEntriesController } from './projects/controllers/project-time-entries.controller';
import { ProjectsController } from './projects/controllers/projects.controller';
import { ProjectMilestoneEntity } from './projects/entities/project-milestone.entity';
import { ProjectTicketActivityEntity } from './projects/entities/project-ticket-activity.entity';
import { ProjectTicketAttachmentEntity } from './projects/entities/project-ticket-attachment.entity';
import { ProjectTicketCommentEntity } from './projects/entities/project-ticket-comment.entity';
import { ProjectTicketEntity } from './projects/entities/project-ticket.entity';
import { ProjectTimeEntryEntity } from './projects/entities/project-time-entry.entity';
import { ProjectEntity } from './projects/entities/project.entity';
import { ProjectBoardGateway } from './projects/gateways/project-board.gateway';
import { ProjectMilestonesRepository } from './projects/repositories/project-milestones.repository';
import { ProjectTicketActivitiesRepository } from './projects/repositories/project-ticket-activities.repository';
import { ProjectTicketCommentsRepository } from './projects/repositories/project-ticket-comments.repository';
import { ProjectTicketsRepository } from './projects/repositories/project-tickets.repository';
import { ProjectTimeEntriesRepository } from './projects/repositories/project-time-entries.repository';
import { ProjectsRepository } from './projects/repositories/projects.repository';
import { ProjectBillingTermsService } from './projects/services/project-billing-terms.service';
import { ProjectBillingService } from './projects/services/project-billing.service';
import { ProjectBoardRealtimeService } from './projects/services/project-board-realtime.service';
import { ProjectBoardSummaryService } from './projects/services/project-board-summary.service';
import { ProjectCostValuationService } from './projects/services/project-cost-valuation.service';
import { ProjectEffortReportPdfTemplateService } from './projects/services/project-effort-report-pdf-template.service';
import { ProjectEffortReportPdfService } from './projects/services/project-effort-report-pdf.service';
import { ProjectEffortReportService } from './projects/services/project-effort-report.service';
import { ProjectMilestonesService } from './projects/services/project-milestones.service';
import { ProjectStatisticsService } from './projects/services/project-statistics.service';
import { ProjectTicketAttachmentsService } from './projects/services/project-ticket-attachments.service';
import { ProjectTicketsService } from './projects/services/project-tickets.service';
import { ProjectTimeEntriesService } from './projects/services/project-time-entries.service';
import { ProjectsAdminService } from './projects/services/projects-admin.service';
import { ProjectsService } from './projects/services/projects.service';
import { AdminBillNowEnqueueAdapter } from './queue/admin-bill-now-enqueue.adapter';
import { ADMIN_BILL_NOW_ENQUEUE } from './queue/admin-bill-now-enqueue.token';
import { BackorderRetryEnqueueAdapter } from './queue/backorder-retry-enqueue.adapter';
import { BACKORDER_RETRY_ENQUEUE } from './queue/backorder-retry-enqueue.token';
import { DatevExportEnqueueAdapter } from './queue/datev-export-enqueue.adapter';
import { DATEV_EXPORT_ENQUEUE } from './queue/datev-export-enqueue.token';
import { DunningEnqueueAdapter } from './queue/dunning-enqueue.adapter';
import { PlanPriceMigrateEnqueueAdapter } from './queue/plan-price-migrate-enqueue.adapter';
import { PLAN_PRICE_MIGRATE_ENQUEUE } from './queue/plan-price-migrate-enqueue.token';
import { SpoolerEnqueueAdapter } from './queue/spooler-enqueue.adapter';
import { VatIdValidationEnqueueAdapter } from './queue/vat-id-validation-enqueue.adapter';
import { VAT_ID_VALIDATION_ENQUEUE } from './queue/vat-id-validation-enqueue.token';
import { QuickSearchController } from './quick-search/quick-search.controller';
import { QuickSearchService } from './quick-search/quick-search.service';
import { AccountSecurityRepository } from './repositories/account-security.repository';
import { AddonMetersRepository } from './repositories/addon-meters.repository';
import { AddonsRepository } from './repositories/addons.repository';
import { AvailabilitySnapshotsRepository } from './repositories/availability-snapshots.repository';
import { BackordersRepository } from './repositories/backorders.repository';
import { BillingAuditLogsRepository } from './repositories/billing-audit-logs.repository';
import { BillingSettingsOverridesRepository } from './repositories/billing-settings-overrides.repository';
import { CatalogPricesRepository } from './repositories/catalog-prices.repository';
import { ContributorJobRunsRepository } from './repositories/contributor-job-runs.repository';
import { CustomerNumberSequencesRepository } from './repositories/customer-number-sequences.repository';
import { CustomerProfilesRepository } from './repositories/customer-profiles.repository';
import { DatevCreditorAccountsRepository } from './repositories/datev-creditor-accounts.repository';
import { DatevDebtorAccountsRepository } from './repositories/datev-debtor-accounts.repository';
import { DatevExportRepository } from './repositories/datev-export.repository';
import { EmployeeActivityRepository } from './repositories/employee-activity.repository';
import { EmployeeNumberSequencesRepository } from './repositories/employee-number-sequences.repository';
import { EmployeeProfilesRepository } from './repositories/employee-profiles.repository';
import { InvoiceCreditDocumentsRepository } from './repositories/invoice-credit-documents.repository';
import { InvoiceLineItemsRepository } from './repositories/invoice-line-items.repository';
import { InvoiceNumberSequencesRepository } from './repositories/invoice-number-sequences.repository';
import { InvoicePromotionApplicationsRepository } from './repositories/invoice-promotion-applications.repository';
import { InvoiceVoidDocumentsRepository } from './repositories/invoice-void-documents.repository';
import { InvoicesRepository } from './repositories/invoices.repository';
import { MetersRepository } from './repositories/meters.repository';
import { OpenPositionsRepository } from './repositories/open-positions.repository';
import { OssThresholdLedgersRepository } from './repositories/oss-threshold-ledgers.repository';
import { PaymentAttemptsRepository } from './repositories/payment-attempts.repository';
import { PaymentRefundsRepository } from './repositories/payment-refunds.repository';
import { PaymentWebhookEventsRepository } from './repositories/payment-webhook-events.repository';
import { PostalLettersRepository } from './repositories/postal-letters.repository';
import { ProfileOverviewRepository } from './repositories/profile-overview.repository';
import { PromotionRedemptionsRepository } from './repositories/promotion-redemptions.repository';
import { PromotionsRepository } from './repositories/promotions.repository';
import { ProviderPriceSnapshotsRepository } from './repositories/provider-price-snapshots.repository';
import { PublicWithdrawalRequestsRepository } from './repositories/public-withdrawal-requests.repository';
import { ReservedHostnamesRepository } from './repositories/reserved-hostnames.repository';
import { ScriptPayloadsRepository } from './repositories/script-payloads.repository';
import { ScriptsRepository } from './repositories/scripts.repository';
import { ServicePlanMetersRepository } from './repositories/service-plan-meters.repository';
import { ServicePlanPriceVariantsRepository } from './repositories/service-plan-price-variants.repository';
import { ServicePlansRepository } from './repositories/service-plans.repository';
import { ServiceTypeMetersRepository } from './repositories/service-type-meters.repository';
import { ServiceTypesRepository } from './repositories/service-types.repository';
import { SubscriptionAddonsRepository } from './repositories/subscription-addons.repository';
import { SubscriptionConfigChangesRepository } from './repositories/subscription-config-changes.repository';
import { SubscriptionItemsRepository } from './repositories/subscription-items.repository';
import { SubscriptionNumberSequencesRepository } from './repositories/subscription-number-sequences.repository';
import { SubscriptionsRepository } from './repositories/subscriptions.repository';
import { SupplierContractsRepository } from './repositories/supplier-contracts.repository';
import { SupplierInvoiceLineItemsRepository } from './repositories/supplier-invoice-line-items.repository';
import { SupplierInvoiceNumberSequencesRepository } from './repositories/supplier-invoice-number-sequences.repository';
import { SupplierInvoicesRepository } from './repositories/supplier-invoices.repository';
import { SupplierNumberSequencesRepository } from './repositories/supplier-number-sequences.repository';
import { SupplierProfilesRepository } from './repositories/supplier-profiles.repository';
import { UsageRecordsRepository } from './repositories/usage-records.repository';
import { UsersBillingDayRepository } from './repositories/users-billing-day.repository';
import { BillingSearchModule } from './search/billing-search.module';
import { SearchReindexJobHandler } from './search/search-reindex.job-handler';
import { AddonChildrenService } from './services/addon-children.service';
import { AddonLifecycleService } from './services/addon-lifecycle.service';
import type { BillingAddonModule } from './services/addon-module-registry.service';
import { AddonModuleRegistryService } from './services/addon-module-registry.service';
import { AddonNavigationService } from './services/addon-navigation.service';
import { AddonService } from './services/addon.service';
import { AdminBackordersService } from './services/admin-backorders.service';
import { AdminBillNowService } from './services/admin-bill-now.service';
import { AdminFileManagerService } from './services/admin-file-manager.service';
import { AdminOverviewService } from './services/admin-overview.service';
import { AutoBillingService } from './services/auto-billing.service';
import { AvailabilityService } from './services/availability.service';
import { BackorderRetryJobHandler } from './services/backorder-retry.job-handler';
import { BackorderService } from './services/backorder.service';
import { BillingAdminService } from './services/billing-admin.service';
import { BillingAuditLogService } from './services/billing-audit-log.service';
import { BillingDocumentBrandingConfigService } from './services/billing-document-branding-config.service';
import { BillingDocumentTermsConfigService } from './services/billing-document-terms-config.service';
import { BillingIssuerConfigService } from './services/billing-issuer-config.service';
import { BillingMetricsCollectorService } from './services/billing-metrics-collector.service';
import { BillingOutputLanguageService } from './services/billing-output-language.service';
import { BillingScheduleService } from './services/billing-schedule.service';
import { BillingSettingsService } from './services/billing-settings.service';
import { BillingStatisticsQueryService } from './services/billing-statistics-query.service';
import { BillingTenantService } from './services/billing-tenant.service';
import { CancellationPolicyService } from './services/cancellation-policy.service';
import { CatalogPriceViewsService } from './services/catalog-price-views.service';
import { CatalogPricesService } from './services/catalog-prices.service';
import { ContributorCollectJobHandler } from './services/contributor-collect.job-handler';
import { ContributorJobRegistryService } from './services/contributor-job-registry.service';
import { ContributorMigrationService } from './services/contributor-migration.service';
import { CurrencyPricingService } from './services/currency-pricing.service';
import { CustomerBillingLockService } from './services/customer-billing-lock.service';
import { CustomerCatalogPricingService } from './services/customer-catalog-pricing.service';
import { CustomerCurrencyService } from './services/customer-currency.service';
import { CustomerProfilesAdminService } from './services/customer-profiles-admin.service';
import { CustomerProfilesService } from './services/customer-profiles.service';
import { CustomerReferencesService } from './services/customer-references.service';
import { CustomerServicesService } from './services/customer-services.service';
import { DatevBookingMapperService } from './services/datev-booking-mapper.service';
import { DatevCreditorAccountService } from './services/datev-creditor-account.service';
import { DatevCreditorMapperService } from './services/datev-creditor-mapper.service';
import { DatevDebtorAccountService } from './services/datev-debtor-account.service';
import { DatevDebtorMapperService } from './services/datev-debtor-mapper.service';
import { DatevDocumentArchiveService } from './services/datev-document-archive.service';
import { DatevExportAdminService } from './services/datev-export-admin.service';
import { DatevExportConfigService } from './services/datev-export-config.service';
import { DatevExportJobHandler } from './services/datev-export.job-handler';
import { DatevExportService } from './services/datev-export.service';
import { DatevExtfCsvService } from './services/datev-extf-csv.service';
import { DocumentSettlementService } from './services/document-settlement.service';
import { EInvoiceEmbedService } from './services/e-invoice-embed.service';
import { EInvoiceFormatConfigService } from './services/e-invoice-format-config.service';
import { EInvoiceInboundParseService } from './services/e-invoice-inbound-parse.service';
import { EInvoiceUblService } from './services/e-invoice-ubl.service';
import { EInvoiceXmlService } from './services/e-invoice-xml.service';
import { EmployeeProfilesAdminService } from './services/employee-profiles-admin.service';
import { EmployeeProfilesService } from './services/employee-profiles.service';
import { EurLimitService } from './services/eur-limit.service';
import { ExchangeRatesService } from './services/exchange-rates.service';
import { HostnameReservationService } from './services/hostname-reservation.service';
import { IntegratedAddonCatalogService } from './services/integrated-addon-catalog.service';
import { IntegratedScriptCatalogService } from './services/integrated-script-catalog.service';
import { IntegratedStackRegistryService } from './services/integrated-stack-registry.service';
import type { IntegratedStackModule } from './services/integrated-stack-registry.service';
import { InvoiceAdminService } from './services/invoice-admin.service';
import { InvoiceAutoPaymentJobHandler } from './services/invoice-auto-payment.job-handler';
import { InvoiceCreationService } from './services/invoice-creation.service';
import { InvoiceIssuanceService } from './services/invoice-issuance.service';
import { InvoiceOverdueJobHandler } from './services/invoice-overdue.job-handler';
import { InvoicePdfHtmlRendererService } from './services/invoice-pdf-html-renderer.service';
import { InvoicePdfTemplateService } from './services/invoice-pdf-template.service';
import { InvoicePdfService } from './services/invoice-pdf.service';
import { INVOICE_SETTLEMENT_LISTENER } from './services/invoice-settlement-listener.port';
import { InvoiceTaxContextService } from './services/invoice-tax-context.service';
import { InvoiceService } from './services/invoice.service';
import { ManualInvoiceService } from './services/manual-invoice.service';
import { MeterBillingService } from './services/meter-billing.service';
import { MeterCollectJobHandler } from './services/meter-collect.job-handler';
import { MeterService } from './services/meter.service';
import { OpenPositionInvoiceJobHandler } from './services/open-position-invoice.job-handler';
import { OsImageSelectionService } from './services/os-image-selection.service';
import { OssThresholdService } from './services/oss-threshold.service';
import { PaymentOrchestrationService } from './services/payment-orchestration.service';
import { PlanBaseCurrencyService } from './services/plan-base-currency.service';
import { PlanInfrastructurePriceService } from './services/plan-infrastructure-price.service';
import { PlanOsImageValidationService } from './services/plan-os-image-validation.service';
import { PlanPricingPreviewService } from './services/plan-pricing-preview.service';
import { PriceRecalcJobHandler } from './services/price-recalc.job-handler';
import { PricingService } from './services/pricing.service';
import { ProfileOverviewService } from './services/profile-overview.service';
import { PromotionAdminService } from './services/promotion-admin.service';
import { PromotionApplicationService } from './services/promotion-application.service';
import { PromotionRedemptionService } from './services/promotion-redemption.service';
import { PromotionValidationService } from './services/promotion-validation.service';
import { ProviderCatalogDispatchService } from './services/provider-catalog-dispatch.service';
import { ProviderLocationsService } from './services/provider-locations.service';
import type { BillingProviderModule } from './services/provider-module-registry.service';
import { ProviderModuleRegistryService } from './services/provider-module-registry.service';
import { ProviderPricingService } from './services/provider-pricing.service';
import { ProviderRegistryService } from './services/provider-registry.service';
import { ProviderServerTypesService } from './services/provider-server-types.service';
import { ProviderSettingsService } from './services/provider-settings.service';
import { ProvisioningDispatchService } from './services/provisioning-dispatch.service';
import { PublicDomainEndingsService } from './services/public-domain-endings.service';
import { PublicPlanBuilderService } from './services/public-plan-builder.service';
import { PublicWithdrawalService } from './services/public-withdrawal.service';
import { ReferenceDocumentsService } from './services/reference-documents.service';
import { ScriptDeliveryService } from './services/script-delivery.service';
import { ScriptDispatchService } from './services/script-dispatch.service';
import type { ScriptModule } from './services/script-module-registry.service';
import { ScriptModuleRegistryService } from './services/script-module-registry.service';
import { ScriptService } from './services/script.service';
import { ServerTeardownService } from './services/server-teardown.service';
import { ServicePlanPriceRecalcService } from './services/service-plan-price-recalc.service';
import { ServiceSuspensionService } from './services/service-suspension.service';
import { SshHostKeyPinService } from './services/ssh-host-key-pin.service';
import { StartRatesAdminService } from './services/start-rates-admin.service';
import { StartRatesService } from './services/start-rates.service';
import { StoredFileRegistryService } from './services/stored-file-registry.service';
import { StoredFileScopeRenameService } from './services/stored-file-scope-rename.service';
import { StoredFileSigningConfigService } from './services/stored-file-signing-config.service';
import { StoredFilesBackfillJobHandler } from './services/stored-files-backfill.job-handler';
import { SubscriptionBillingJobHandler } from './services/subscription-billing.job-handler';
import { SubscriptionChargePeriodService } from './services/subscription-charge-period.service';
import { SubscriptionConfigChangeBillingService } from './services/subscription-config-change-billing.service';
import { SubscriptionConfigChangeJobHandler } from './services/subscription-config-change.job-handler';
import { SubscriptionConfigChangeService } from './services/subscription-config-change.service';
import { SubscriptionCurrencyPricingService } from './services/subscription-currency-pricing.service';
import { SubscriptionExpirationJobHandler } from './services/subscription-expiration.job-handler';
import { SubscriptionInstantCancelJobHandler } from './services/subscription-instant-cancel.job-handler';
import { SubscriptionItemServerService } from './services/subscription-item-server.service';
import { SubscriptionItemUpdateJobHandler } from './services/subscription-item-update.job-handler';
import { SubscriptionPeriodChargeService } from './services/subscription-period-charge.service';
import { SubscriptionProvisioningJobHandler } from './services/subscription-provisioning.job-handler';
import { SubscriptionReferencesService } from './services/subscription-references.service';
import { SubscriptionRenewalReminderJobHandler } from './services/subscription-renewal-reminder.job-handler';
import { SubscriptionSetupFeeService } from './services/subscription-setup-fee.service';
import { SubscriptionTeardownService } from './services/subscription-teardown.service';
import { SubscriptionWithdrawalJobHandler } from './services/subscription-withdrawal.job-handler';
import { SubscriptionService } from './services/subscription.service';
import { SupplierContractsService } from './services/supplier-contracts.service';
import { SupplierInvoicePdfService } from './services/supplier-invoice-pdf.service';
import { SupplierInvoicesAdminService } from './services/supplier-invoices-admin.service';
import { SupplierProfilesAdminService } from './services/supplier-profiles-admin.service';
import { SupplierProfilesService } from './services/supplier-profiles.service';
import { TaxCalculationService } from './services/tax-calculation.service';
import { TaxPreviewService } from './services/tax-preview.service';
import { TaxRateConfigService } from './services/tax-rate-config.service';
import { TaxTreatmentService } from './services/tax-treatment.service';
import { TenantsGlobalViewsConfigService } from './services/tenants-global-views-config.service';
import { UsageService } from './services/usage.service';
import { VatIdValidationJobHandler } from './services/vat-id-validation.job-handler';
import { VatIdValidationService } from './services/vat-id-validation.service';
import { WithdrawalPolicyService } from './services/withdrawal-policy.service';
import { WithdrawalRefundService } from './services/withdrawal-refund.service';
import { AdminShipmentsController, ShipmentsController } from './shipments/controllers/shipments.controllers';
import { ShipmentsRepository } from './shipments/repositories/shipments.repository';
import { ShipmentsService } from './shipments/services/shipments.service';
import { AdminShippingZonesController } from './shipping/controllers/admin-shipping.controller';
import { SHIPPING_ENTITIES } from './shipping/entities';
import { ShippingZonesRepository } from './shipping/repositories/shipping-zones.repository';
import { ShippingAdminService } from './shipping/services/shipping-admin.service';
import { ShippingPreviewService } from './shipping/services/shipping-preview.service';
import { ShippingQuoteService } from './shipping/services/shipping-quote.service';
import { SubscriptionShippingService } from './shipping/services/subscription-shipping.service';
import { CustomerDeliveryAddressesController } from './shop/controllers/customer-delivery-addresses.controller';
import { ServicePlanImagesController } from './shop/controllers/service-plan-images.controller';
import {
  AdminArticleOrdersController,
  ArticleOrdersController,
  ShopCatalogController,
} from './shop/controllers/shop.controllers';
import { SHOP_ENTITIES } from './shop/entities';
import { ArticleOrdersRepository } from './shop/repositories/article-orders.repository';
import { CustomerDeliveryAddressesRepository } from './shop/repositories/customer-delivery-addresses.repository';
import { ArticleOrderWithdrawalService } from './shop/services/article-order-withdrawal.service';
import { ArticleOrdersService } from './shop/services/article-orders.service';
import { DeliveryAddressesService } from './shop/services/delivery-addresses.service';
import { InventoryReservationService } from './shop/services/inventory-reservation.service';
import { ServicePlanImagesService } from './shop/services/service-plan-images.service';
import { ShopCatalogService } from './shop/services/shop-catalog.service';
import { SubscriptionConfirmationService } from './shop/services/subscription-confirmation.service';
import { SubscriptionShopService } from './shop/services/subscription-shop.service';
import { AdminSigningKeysController } from './signing/controllers/admin-signing-keys.controller';
import { PublicDocumentVerificationController } from './signing/controllers/public-document-verification.controller';
import { SigningKeyEntity } from './signing/entities/signing-key.entity';
import { SigningKeysRepository } from './signing/repositories/signing-keys.repository';
import { DocumentVerificationService } from './signing/services/document-verification.service';
import { PdfSignatureVerificationService } from './signing/services/pdf-signature-verification.service';
import { PlatformPdfSealService } from './signing/services/platform-pdf-seal.service';
import { SigningKeysService } from './signing/services/signing-keys.service';
import { AdminSpoolerController } from './spooler/admin-spooler.controller';
import { DocumentDeliveryService } from './spooler/document-delivery.service';
import { SpoolJobOutputEntity } from './spooler/entities/spool-job-output.entity';
import { SpoolJobEntity } from './spooler/entities/spool-job.entity';
import { DocumentSendSpoolHandler } from './spooler/handlers/document-send.spool-handler';
import { DOWNLOAD_SPOOL_HANDLERS, SpoolExportArchiveService } from './spooler/handlers/download.spool-handlers';
import {
  InventoryLabelsSpoolHandler,
  InventoryMovementSpoolHandler,
  ProjectEffortReportSpoolHandler,
} from './spooler/handlers/printout.spool-handlers';
import { PreferredLetterService } from './spooler/preferred-letter.service';
import { SpoolDownloadService } from './spooler/spool-download.service';
import { SpoolJobsRepository } from './spooler/spool-jobs.repository';
import type { SpoolKindHandler } from './spooler/spool-kind-handler.interface';
import { SpoolPrintoutService } from './spooler/spool-printout.service';
import { SPOOLER_ENQUEUE } from './spooler/spooler-enqueue.token';
import { SPOOLER_INIT } from './spooler/spooler-init.token';
import { SpoolerService } from './spooler/spooler.service';
import { AccountSecurityTrustScoreProvider } from './trust-score/account-security-trust-score.provider';
import { CustomerTrustScoreService } from './trust-score/customer-trust-score.service';
import { EmployeeTrustScoreService } from './trust-score/employee-trust-score.service';
import { InternalBillingTrustScoreProvider } from './trust-score/internal-billing-trust-score.provider';
import { InternalEmployeeTrustScoreProvider } from './trust-score/internal-employee-trust-score.provider';
import { InternalSupplierTrustScoreProvider } from './trust-score/internal-supplier-trust-score.provider';
import { ProfileTrustRecomputeListener } from './trust-score/profile-trust-recompute.listener';
import { SupplierTrustScoreService } from './trust-score/supplier-trust-score.service';
import { TrustScoreProviderRegistry } from './trust-score/trust-score-provider.registry';
import { resolveContributorNestImports } from './utils/contributor-nest-registration';
import type { RegisteredContributorNestModule } from './utils/contributor-nest.types';
import {
  AdminVehicleAccidentsController,
  AdminVehicleFuelController,
  AdminVehicleGeoController,
  AdminVehicleMaintenanceController,
  AdminVehiclesController,
  AdminVehicleTelematicsController,
  AdminVehicleTripsController,
} from './vehicles/controllers/admin-vehicles.controllers';
import { ProjectTripsController } from './vehicles/controllers/project-trips.controller';
import { VEHICLE_ENTITIES } from './vehicles/entities';
import { VehicleAccidentsService } from './vehicles/services/vehicle-accidents.service';
import { VehicleDocumentsPdfService } from './vehicles/services/vehicle-documents-pdf.service';
import { VehicleFuelService } from './vehicles/services/vehicle-fuel.service';
import { VehicleGeocodingService } from './vehicles/services/vehicle-geocoding.service';
import { VehicleMaintenanceService } from './vehicles/services/vehicle-maintenance.service';
import { VehicleRemindersService } from './vehicles/services/vehicle-reminders.service';
import {
  VEHICLE_SPOOL_HANDLERS,
  VehicleAccidentReportSpoolHandler,
  VehicleAttachmentSpoolHandler,
  VehicleLogbookSpoolHandler,
} from './vehicles/services/vehicle-spool.handlers';
import { VehicleStatisticsService } from './vehicles/services/vehicle-statistics.service';
import { VehicleTripsService } from './vehicles/services/vehicle-trips.service';
import { VehiclesService } from './vehicles/services/vehicles.service';

@Module({
  imports: [
    BillingContributorHostModule,
    AddonOfferingModule,
    HetznerContributorModule,
    DigitalOceanContributorModule,
    VultrContributorModule,
    LinodeContributorModule,
    AwsContributorModule,
    AzureContributorModule,
    DataforestContributorModule,
    ContainerManagerContributorModule,
    DnsManagerContributorModule,
    AntivirusContributorModule,
    UpdateManagerContributorModule,
    NetworkManagerContributorModule,
    InterconnectContributorModule,
    AgenstraControllerContributorModule,
    AgenstraManagerContributorModule,
    DecabillBillingContributorModule,
    BillingIdentityEmailBridgeModule,
    BillingIdentityNotificationBridgeModule,
    BillingUpdatesModule,
    billingActionCenterModule,
    billingInAppNotificationsModule,
    billingLiveModule,
    BillingInAppRecipientsModule,
    BillingSearchModule,
    TypeOrmModule.forFeature([
      UserNotificationPreferenceEntity,
      AddonMetricSampleEntity,
      NodeAgentEntity,
      NodeAgentServerKeyEntity,
      SigningKeyEntity,
      DocumentNumberSequenceEntity,
      DocumentBuildingBlockEntity,
      DocumentBuildingBlockVersionEntity,
      DocumentTemplateEntity,
      DocumentTemplateVersionEntity,
      DocumentEntity,
      DocumentPartyEntity,
      DocumentFieldEntity,
      DocumentSignatureEntity,
      DocumentEventEntity,
      DocumentLinkEntity,
      ExternalSignerEntity,
      NodeActionEntity,
      NodeAgentMetricSampleEntity,
      DnsZoneEntity,
      DnsZoneGrantEntity,
      ServicePlanDnsZoneEntity,
      ServiceTypeEntity,
      ServicePlanEntity,
      ServicePlanMeterEntity,
      ServiceTypeMeterEntity,
      ScriptEntity,
      ScriptPayloadEntity,
      ContributorJobRunEntity,
      AddonEntity,
      AddonMeterEntity,
      SubscriptionAddonEntity,
      SubscriptionEntity,
      SubscriptionConfigChangeEntity,
      SubscriptionItemEntity,
      ReservedHostnameEntity,
      MeterEntity,
      UsageRecordEntity,
      InvoiceEntity,
      InvoicePromotionApplicationEntity,
      PromotionEntity,
      BillingSettingsOverrideEntity,
      PromotionRedemptionEntity,
      InvoiceVoidDocumentEntity,
      InvoiceCreditDocumentEntity,
      InvoiceLineItemEntity,
      InvoiceNumberSequenceEntity,
      SubscriptionNumberSequenceEntity,
      CustomerNumberSequenceEntity,
      PaymentAttemptEntity,
      PaymentRefundEntity,
      PaymentWebhookEventEntity,
      PostalLetterEntity,
      SpoolJobEntity,
      DunningLevelEntity,
      DunningCaseEntity,
      DunningNoticeEntity,
      CollectionCaseEntity,
      CollectionCaseEventEntity,
      SpoolJobOutputEntity,
      BillingAuditLogEntity,
      OpenPositionEntity,
      ProviderPriceSnapshotEntity,
      BackorderEntity,
      AvailabilitySnapshotEntity,
      CustomerProfileEntity,
      EmployeeProfileEntity,
      EmployeeNumberSequenceEntity,
      OssThresholdLedgerEntity,
      UserEntity,
      RevokedUserTokenEntity,
      UserPersonalAccessTokenEntity,
      DatevExportEntity,
      StoredFileEntity,
      DatevDebtorAccountEntity,
      DatevCreditorAccountEntity,
      SupplierProfileEntity,
      SupplierContractEntity,
      SupplierInvoiceEntity,
      OfferEntity,
      OfferLineItemEntity,
      OfferNumberSequenceEntity,
      InventoryWarehouseEntity,
      InventoryCompartmentEntity,
      InventoryArticleEntity,
      InventoryStockEntity,
      InventoryMovementEntity,
      DocumentSettlementEntity,
      AccountingChartEntity,
      AccountingAccountEntity,
      AccountingTaxCodeEntity,
      AccountingFiscalYearEntity,
      AccountingPeriodEntity,
      AccountingEntryNumberSequenceEntity,
      AccountingJournalEntryEntity,
      AccountingJournalLineEntity,
      AccountingEntryLinkEntity,
      AccountingFxRateEntity,
      AccountingPostingIssueEntity,
      AccountingVatReturnEntity,
      AccountingFinancialAccountEntity,
      AccountingBankImportEntity,
      AccountingBankStatementEntity,
      AccountingBankTransactionEntity,
      AccountingCsvMappingEntity,
      AccountingMatchRuleEntity,
      AccountingFixedAssetEntity,
      InventoryWithdrawalRequestEntity,
      InventoryNumberSequenceEntity,
      InventorySerialUnitEntity,
      InventoryLendingEntity,
      CostCenterEntity,
      CostCenterAssignmentEntity,
      CostCenterBudgetEntity,
      CostCenterBookingEntity,
      CostCenterSourceStateEntity,
      CostCenterAllocationKeyEntity,
      CostCenterAllocationRunEntity,
      ...VEHICLE_ENTITIES,
      ...SHOP_ENTITIES,
      ...CART_ENTITIES,
      ...SHIPPING_ENTITIES,
      CatalogPriceEntity,
      SupplierInvoiceLineItemEntity,
      SupplierNumberSequenceEntity,
      SupplierInvoiceNumberSequenceEntity,
      ProjectEntity,
      ProjectMilestoneEntity,
      ProjectTicketEntity,
      ProjectTicketAttachmentEntity,
      CustomerReferenceEntity,
      CustomerCloudAccountEntity,
      CustomerDnsAccountEntity,
      ServicePlanPriceVariantEntity,
      CustomerCloudAccountServiceTypeEntity,
      ReferenceDocumentEntity,
      ProjectTicketCommentEntity,
      ProjectTicketActivityEntity,
      ProjectTimeEntryEntity,
      PublicWithdrawalRequestEntity,
    ]),
    RedisCacheModule,
    FileStorageModule,
    BillingIdentityEmailBridgeModule,
  ],
  controllers: [
    AdminSigningKeysController,
    PublicDocumentVerificationController,
    ...DOCUMENT_CONTROLLERS,
    ServiceMetricsController,
    PublicNodeAgentController,
    NodeAgentController,
    AdminNodeAgentsController,
    AdminServiceMetricsController,
    AdminDnsZonesController,
    AdminAccountingSetupController,
    AdminAccountingJournalController,
    AdminAccountingVatController,
    AdminAccountingBankingController,
    AdminAccountingAssetsController,
    AdminCostCentersController,
    // Fleet: sub-resource controllers before AdminVehiclesController (static paths before its `:id` routes).
    AdminVehicleFuelController,
    AdminVehicleMaintenanceController,
    AdminVehicleAccidentsController,
    AdminVehicleGeoController,
    AdminVehiclesController,
    AdminVehicleTripsController,
    AdminVehicleTelematicsController,
    ProjectTripsController,
    ServiceTypesController,
    ScriptsController,
    IntegratedStacksController,
    ContributorNavigationController,
    AddonsController,
    MetersController,
    PublicExchangeRatesController,
    PublicServicePlanOfferingsController,
    PublicDomainEndingsController,
    PublicPlanBuilderController,
    PublicWithdrawalController,
    PublicScriptPayloadsController,
    ServicePlansController,
    ServicePlanPricesController,
    AvailabilityController,
    SubscriptionItemsController,
    SubscriptionsController,
    BackordersController,
    PricingController,
    CustomerAccountStandingController,
    CustomerTasksController,
    QuickSearchController,
    InvoicesController,
    PromotionsController,
    AdminPromotionsController,
    AdminOffersController,
    OffersController,
    AdminInventoryLocationsController,
    AdminInventoryArticlesController,
    AdminInventoryMovementsController,
    AdminInventoryWithdrawalRequestsController,
    AdminInventoryArticleImagesController,
    ServicePlanImagesController,
    ShopCatalogController,
    ArticleOrdersController,
    AdminArticleOrdersController,
    CartController,
    ShipmentsController,
    AdminShipmentsController,
    AdminShippingZonesController,
    AdminBackordersController,
    CustomerDeliveryAddressesController,
    AdminInventoryLendingsController,
    AdminInventorySerialUnitsController,
    AdminInventoryLabelsController,
    AdminBillingController,
    AdminSubscriptionItemsController,
    AdminSubscriptionMetersController,
    AdminCustomerProfilesController,
    AdminSupplierProfilesController,
    AdminEmployeeProfilesController,
    AdminSupplierInvoicesController,
    AdminCustomerAutoBillingController,
    AdminDatevExportsController,
    AdminBillingSettingsController,
    AdminFileManagerController,
    AdminOverviewController,
    AdminExchangeRatesController,
    AdminCatalogPricesController,
    AdminActionCenterController,
    PaymentsWebhookController,
    PostalWebhookController,
    CollectionWebhookController,
    AdminDunningController,
    AdminCollectionController,
    DunningCustomerController,
    AdminSpoolerController,
    AdminUsageController,
    UsageController,
    CustomerProfilesController,
    EmployeeProfileController,
    UserNotificationPreferencesController,
    BillingInAppNotificationsController,
    CustomerAutoBillingController,
    ProjectsController,
    AdminProjectsController,
    ProjectMilestonesController,
    ProjectTicketsController,
    ProjectTicketAttachmentsController,
    CustomerReferencesController,
    AdminCustomerReferencesController,
    CustomerCloudAccountsController,
    AdminCustomerCloudAccountsController,
    CustomerDnsAccountsController,
    AdminCustomerDnsAccountsController,
    AdminSubscriptionReferencesController,
    ProjectTimeEntriesController,
  ],
  providers: [
    AvailabilityService,
    CostCenterResolverService,
    CostCenterLedgerService,
    CostCenterAllocationService,
    CostCentersAdminService,
    VehiclesService,
    VehicleTripsService,
    VehicleFuelService,
    VehicleMaintenanceService,
    VehicleAccidentsService,
    VehicleGeocodingService,
    VehicleStatisticsService,
    VehicleDocumentsPdfService,
    VehicleRemindersService,
    ...VEHICLE_SPOOL_HANDLERS,
    BackorderService,
    BackorderRetryJobHandler,
    BillingScheduleService,
    CancellationPolicyService,
    WithdrawalPolicyService,
    WithdrawalRefundService,
    ServerTeardownService,
    SubscriptionTeardownService,
    SubscriptionPeriodChargeService,
    StartRatesService,
    StartRatesAdminService,
    SubscriptionSetupFeeService,
    ServiceLifecycleHandlerService,
    ScriptService,
    AddonService,
    AddonChildrenService,
    AddonNavigationService,
    MeterService,
    MeterBillingService,
    AddonLifecycleService,
    ScriptDispatchService,
    ScriptDeliveryService,
    ContributorJobRegistryService,
    ContributorMigrationService,
    ContributorCollectJobHandler,
    ProvisioningDispatchService,
    ProviderCatalogDispatchService,
    MeterCollectJobHandler,
    SearchReindexJobHandler,
    HostnameReservationService,
    DnsZonesRepository,
    DnsZoneGrantsRepository,
    ServicePlanDnsZonesRepository,
    CloudflareDnsProvider,
    {
      provide: DNS_PROVIDER_INIT,
      useFactory: async (
        factory: DnsProviderFactory,
        cloudflare: CloudflareDnsProvider,
        dynamicLoader: DynamicProviderLoaderService,
      ) => {
        factory.registerProvider(cloudflare);

        await registerDynamicProviders<DnsProvider>({
          envKey: 'DYNAMIC_DNS_PROVIDERS',
          criticality: 'optional',
          register: (provider) => factory.registerProvider(provider),
          dynamicLoader,
          loggerContext: 'DnsProviderFactory',
        });

        return true;
      },
      inject: [DnsProviderFactory, CloudflareDnsProvider, DynamicProviderLoaderService],
    },
    CustomerDnsAccountsService,
    DnsZonesService,
    ServiceHostnameDnsService,
    LeasedHostnameDnsService,
    NodeAgentsRepository,
    NodeActionsRepository,
    NodeAgentServerKeysRepository,
    NodeAgentMetricSamplesRepository,
    NodeAgentBusService,
    NodeAgentServerKeyService,
    NodeAgentBundleService,
    NodeAgentEnrollmentService,
    NodeAgentInstallerService,
    NodeActionsService,
    NodeAgentSessionsService,
    NodeAgentTransportService,
    NodeAgentAdminService,
    NodeAgentMaintenanceJobHandler,
    NodeAgentGateway,
    ProviderSettingsService,
    AddonMetricSamplesRepository,
    AddonMetricsCollectorService,
    ServiceMetricsService,
    ProviderServerTypesService,
    PlanInfrastructurePriceService,
    ServicePlanPriceVariantsRepository,
    CatalogPricesRepository,
    CatalogPricesService,
    CatalogPriceViewsService,
    CurrencyPricingService,
    CustomerCurrencyService,
    CustomerCatalogPricingService,
    SubscriptionCurrencyPricingService,
    ProviderLocationsService,
    OsImageSelectionService,
    IntegratedAddonCatalogService,
    IntegratedScriptCatalogService,
    PlanOsImageValidationService,
    TaxRateConfigService,
    TaxTreatmentService,
    TaxCalculationService,
    VatIdValidationService,
    VatIdValidationJobHandler,
    VatIdValidationEnqueueAdapter,
    {
      provide: VAT_ID_VALIDATION_ENQUEUE,
      useExisting: VatIdValidationEnqueueAdapter,
    },
    OssThresholdLedgersRepository,
    OssThresholdService,
    InvoiceTaxContextService,
    TaxPreviewService,
    BillingIssuerConfigService,
    BillingDocumentTermsConfigService,
    BillingDocumentBrandingConfigService,
    BillingOutputLanguageService,
    SigningKeysRepository,
    SigningKeysService,
    PlatformPdfSealService,
    PdfSignatureVerificationService,
    DocumentVerificationService,
    ...DOCUMENT_PROVIDERS,
    AdminBillNowEnqueueAdapter,
    DatevExportEnqueueAdapter,
    PlanPriceMigrateEnqueueAdapter,
    {
      provide: ADMIN_BILL_NOW_ENQUEUE,
      useExisting: AdminBillNowEnqueueAdapter,
    },
    {
      provide: DATEV_EXPORT_ENQUEUE,
      useExisting: DatevExportEnqueueAdapter,
    },
    {
      provide: PLAN_PRICE_MIGRATE_ENQUEUE,
      useExisting: PlanPriceMigrateEnqueueAdapter,
    },
    AdminBillNowService,
    BillingAdminService,
    BillingMetricsCollectorService,
    BillingAuditLogService,
    BillingTenantService,
    TenantsGlobalViewsConfigService,
    BillingSettingsOverridesRepository,
    BillingSettingsService,
    AdminFileManagerService,
    AdminOverviewService,
    ExchangeRatesService,
    StoredFileSigningConfigService,
    StoredFileRegistryService,
    StoredFileScopeRenameService,
    StoredFilesBackfillJobHandler,
    BillingStatisticsQueryService,
    InvoiceAdminService,
    DocumentSettlementService,
    AccountingConfigService,
    AccountingBooksCurrencyService,
    AccountingFxClearingService,
    AccountingChartService,
    AccountingFiscalYearService,
    AccountingJournalService,
    AccountingFxService,
    EurLimitService,
    AccountingFixedAssetService,
    AccountingPostingService,
    AccountingCatchUpService,
    AccountingReportsService,
    AccountingVatReturnService,
    AccountingReconciliationService,
    AccountingBankImportService,
    AccountingProcessorSyncService,
    AccountingInventoryValuationService,
    AccountingClosingService,
    AccountingAdminService,
    AccountingReferenceService,
    AccountingExportService,
    AccountingDatevLedgerService,
    BankStatementParserService,
    AccountingEnabledGuard,
    EInvoiceFormatConfigService,
    EInvoiceUblService,
    { provide: ACCOUNTING_POSTING_PORT, useExisting: AccountingPostingService },
    { provide: INVENTORY_VALUATION_HOOK, useExisting: AccountingInventoryValuationService },
    ManualInvoiceService,
    EInvoiceXmlService,
    EInvoiceEmbedService,
    InvoicePdfTemplateService,
    InvoicePdfHtmlRendererService,
    InvoicePdfService,
    BillingEmailPublisher,
    BillingEmailAttachmentResolver,
    {
      provide: EMAIL_ATTACHMENT_RESOLVER,
      useExisting: BillingEmailAttachmentResolver,
    },
    {
      provide: EmailDeliveryService,
      useFactory: (
        emailService: EmailService,
        templateRenderer: EmailTemplateRendererService,
        deliveriesRepository: EmailDeliveriesRepository,
        options: NotificationsModuleOptions,
        attachmentResolver: BillingEmailAttachmentResolver,
      ) => new EmailDeliveryService(emailService, templateRenderer, deliveriesRepository, options, attachmentResolver),
      inject: [
        EmailService,
        EmailTemplateRendererService,
        EmailDeliveriesRepository,
        NOTIFICATIONS_MODULE_OPTIONS,
        BillingEmailAttachmentResolver,
      ],
    },
    InvoiceService,
    InvoiceIssuanceService,
    InvoiceCreationService,
    PromotionValidationService,
    PromotionRedemptionService,
    PromotionApplicationService,
    PromotionAdminService,
    SubscriptionChargePeriodService,
    PaymentProcessorFactory,
    StripePaymentProcessor,
    DynamicProviderLoaderService,
    PaymentOrchestrationService,
    AutoBillingService,
    CustomerTrustScoreService,
    SupplierTrustScoreService,
    EmployeeTrustScoreService,
    TrustScoreProviderRegistry,
    InternalBillingTrustScoreProvider,
    InternalSupplierTrustScoreProvider,
    InternalEmployeeTrustScoreProvider,
    AccountSecurityTrustScoreProvider,
    ProfileTrustRecomputeListener,
    ProfileOverviewService,
    ProfileOverviewRepository,
    AccountSecurityRepository,
    EmployeeActivityRepository,
    InvoiceAutoPaymentJobHandler,
    {
      provide: PAYMENT_PROCESSOR_INIT,
      useFactory: async (
        factory: PaymentProcessorFactory,
        stripe: StripePaymentProcessor,
        dynamicLoader: DynamicProviderLoaderService,
      ) => {
        factory.registerProcessor(stripe);

        await registerDynamicProviders<PaymentProcessor>({
          envKey: 'DYNAMIC_PAYMENT_PROCESSORS',
          criticality: 'critical',
          register: (processor) => factory.registerProcessor(processor),
          dynamicLoader,
          loggerContext: 'PaymentProcessorFactory',
        });

        return true;
      },
      inject: [PaymentProcessorFactory, StripePaymentProcessor, DynamicProviderLoaderService],
    },
    PostalLettersRepository,
    PostalProviderFactory,
    PingenPostalProvider,
    PostalLetterDocumentService,
    PostalLetterService,
    {
      provide: POSTAL_PROVIDER_INIT,
      useFactory: async (
        factory: PostalProviderFactory,
        pingen: PingenPostalProvider,
        dynamicLoader: DynamicProviderLoaderService,
      ) => {
        factory.registerProvider(pingen);

        await registerDynamicProviders<PostalProvider>({
          envKey: 'DYNAMIC_POSTAL_PROVIDERS',
          criticality: 'optional',
          register: (provider) => factory.registerProvider(provider),
          dynamicLoader,
          loggerContext: 'PostalProviderFactory',
        });

        return true;
      },
      inject: [PostalProviderFactory, PingenPostalProvider, DynamicProviderLoaderService],
    },
    SpoolJobsRepository,
    SpoolerService,
    SpoolerEnqueueAdapter,
    DunningEnqueueAdapter,
    {
      provide: DUNNING_ENQUEUE,
      useExisting: DunningEnqueueAdapter,
    },
    BackorderRetryEnqueueAdapter,
    {
      provide: BACKORDER_RETRY_ENQUEUE,
      useExisting: BackorderRetryEnqueueAdapter,
    },
    SshHostKeyPinService,
    DunningConfigService,
    DunningLevelsRepository,
    DunningCasesRepository,
    DunningNoticesRepository,
    CollectionCasesRepository,
    DunningNumberSequencesRepository,
    DunningLevelsService,
    DunningChargesService,
    DunningCaseStore,
    DunningDocumentsService,
    DunningService,
    DunningViewService,
    DunningStatisticsService,
    DunningAmountDueService,
    DunningOrderGateService,
    DunningSettlementListener,
    {
      provide: INVOICE_SETTLEMENT_LISTENER,
      useExisting: DunningSettlementListener,
    },
    ServiceSuspensionService,
    CollectionProviderFactory,
    ManualCollectionProvider,
    CollectionService,
    {
      provide: COLLECTION_PROVIDER_INIT,
      useFactory: async (
        factory: CollectionProviderFactory,
        manual: ManualCollectionProvider,
        dynamicLoader: DynamicProviderLoaderService,
      ) => {
        factory.registerProvider(manual);

        await registerDynamicProviders<CollectionProvider>({
          envKey: 'DYNAMIC_COLLECTION_PROVIDERS',
          criticality: 'optional',
          register: (provider) => factory.registerProvider(provider),
          dynamicLoader,
          loggerContext: 'CollectionProviderFactory',
        });

        return true;
      },
      inject: [CollectionProviderFactory, ManualCollectionProvider, DynamicProviderLoaderService],
    },
    {
      provide: SPOOLER_ENQUEUE,
      useExisting: SpoolerEnqueueAdapter,
    },
    DocumentDeliveryService,
    PreferredLetterService,
    SpoolPrintoutService,
    SpoolDownloadService,
    SpoolExportArchiveService,
    ...DOWNLOAD_SPOOL_HANDLERS,
    DocumentSendSpoolHandler,
    InventoryLabelsSpoolHandler,
    InventoryMovementSpoolHandler,
    ProjectEffortReportSpoolHandler,
    {
      provide: SPOOLER_INIT,
      useFactory: (
        spooler: SpoolerService,
        documentSend: DocumentSendSpoolHandler,
        labels: InventoryLabelsSpoolHandler,
        movement: InventoryMovementSpoolHandler,
        effortReport: ProjectEffortReportSpoolHandler,
        logbook: VehicleLogbookSpoolHandler,
        accidentReport: VehicleAccidentReportSpoolHandler,
        vehicleAttachment: VehicleAttachmentSpoolHandler,
        ...downloads: SpoolKindHandler[]
      ) => {
        for (const handler of [
          documentSend,
          labels,
          movement,
          effortReport,
          logbook,
          accidentReport,
          vehicleAttachment,
          ...downloads,
        ]) {
          spooler.registerHandler(handler);
        }

        return true;
      },
      inject: [
        SpoolerService,
        DocumentSendSpoolHandler,
        InventoryLabelsSpoolHandler,
        InventoryMovementSpoolHandler,
        ProjectEffortReportSpoolHandler,
        VehicleLogbookSpoolHandler,
        VehicleAccidentReportSpoolHandler,
        VehicleAttachmentSpoolHandler,
        ...DOWNLOAD_SPOOL_HANDLERS,
      ],
    },
    ProvisioningDispatchService,
    ProviderCatalogDispatchService,
    SubscriptionItemServerService,
    CustomerServicesService,
    CustomerAccountStandingService,
    CustomerAccountTasksSource,
    CustomerServiceTasksSource,
    CustomerTaskChecksRepository,
    CustomerTasksService,
    QuickSearchService,
    PricingService,
    PlanPricingPreviewService,
    PublicDomainEndingsService,
    PublicPlanBuilderService,
    ProviderPricingService,
    SubscriptionService,
    SubscriptionConfigChangeService,
    SubscriptionConfigChangeBillingService,
    ServicePlanPriceRecalcService,
    PublicWithdrawalService,
    UsageService,
    CustomerProfilesService,
    CustomerProfilesAdminService,
    EmployeeProfilesService,
    EmployeeProfilesAdminService,
    SupplierProfilesService,
    SupplierProfilesAdminService,
    SupplierContractsService,
    SupplierInvoicesAdminService,
    OffersRepository,
    OfferLineItemsRepository,
    OfferNumberSequencesRepository,
    InventoryWarehousesRepository,
    InventoryCompartmentsRepository,
    InventoryArticlesRepository,
    InventoryStockRepository,
    InventoryMovementsRepository,
    InventoryWithdrawalRequestsRepository,
    ArticleOrdersRepository,
    ShipmentsRepository,
    CustomerDeliveryAddressesRepository,
    InventoryNumberSequencesRepository,
    InventorySerialUnitsRepository,
    InventoryLendingsRepository,
    InventoryRealtimeService,
    InventoryRealtimeNotifier,
    InventoryMovementPdfService,
    InventoryMovementsService,
    InventoryLocationsService,
    InventoryArticlesService,
    InventoryLendingsService,
    InventorySerialUnitsService,
    InventoryLabelsService,
    InventoryWithdrawalRequestsService,
    InventoryArticleImagesService,
    ServicePlanImagesService,
    InventoryReservationService,
    DeliveryAddressesService,
    ShopCatalogService,
    ArticleOrdersService,
    ArticleOrderWithdrawalService,
    ShipmentsService,
    ShippingZonesRepository,
    ShippingQuoteService,
    ShippingAdminService,
    SubscriptionShippingService,
    ShippingPreviewService,
    AdminBackordersService,
    SubscriptionShopService,
    SubscriptionConfirmationService,
    CartsRepository,
    CartPricingService,
    CartRealtimeService,
    CartService,
    CheckoutService,
    PlanBaseCurrencyService,
    InventoryGateway,
    SubscriptionOrderPreparationService,
    OffersAdminService,
    OffersCustomerService,
    OfferResponseService,
    OfferArchiveService,
    OfferPdfService,
    OfferPdfTemplateService,
    OfferFulfillmentService,
    OfferConfirmationService,
    OfferInvoiceReleaseService,
    OfferInvoicingConfigService,
    OfferStatisticsQueryService,
    OfferExpirationJobHandler,
    OfferFulfillmentJobHandler,
    OfferInvoiceReleaseJobHandler,
    OfferProfileSummaryService,
    SupplierInvoicePdfService,
    EInvoiceInboundParseService,
    ProjectsService,
    ProjectsAdminService,
    ProjectMilestonesService,
    ProjectTicketsService,
    ProjectTicketAttachmentsService,
    CustomerReferencesService,
    CustomerCloudCredentialsService,
    CustomerCloudAccountsService,
    CustomerCloudAccountNoticesService,
    CustomerCloudCatalogSettingsService,
    ReferenceDocumentsService,
    SubscriptionReferencesService,
    ProjectTimeEntriesService,
    ProjectBillingService,
    ProjectBillingTermsService,
    ProjectCostValuationService,
    ProjectStatisticsService,
    ProjectEffortReportService,
    ProjectEffortReportPdfService,
    ProjectEffortReportPdfTemplateService,
    ProjectBoardRealtimeService,
    BillingMeterRealtimeService,
    ProjectBoardSummaryService,
    ProjectBoardGateway,
    ProjectsRepository,
    ProjectMilestonesRepository,
    ProjectTicketsRepository,
    ProjectTicketCommentsRepository,
    ProjectTicketActivitiesRepository,
    ProjectTimeEntriesRepository,
    SubscriptionBillingJobHandler,
    SubscriptionExpirationJobHandler,
    SubscriptionWithdrawalJobHandler,
    SubscriptionInstantCancelJobHandler,
    SubscriptionProvisioningJobHandler,
    SubscriptionConfigChangeJobHandler,
    PriceRecalcJobHandler,
    SubscriptionRenewalReminderJobHandler,
    CustomerBillingLockService,
    OpenPositionInvoiceJobHandler,
    SubscriptionItemUpdateJobHandler,
    EmailService,
    AvailabilitySnapshotsRepository,
    BackordersRepository,
    InvoicesRepository,
    InvoicePromotionApplicationsRepository,
    PromotionsRepository,
    PromotionRedemptionsRepository,
    InvoiceLineItemsRepository,
    InvoiceVoidDocumentsRepository,
    InvoiceCreditDocumentsRepository,
    InvoiceNumberSequencesRepository,
    SubscriptionNumberSequencesRepository,
    CustomerNumberSequencesRepository,
    PaymentAttemptsRepository,
    PaymentRefundsRepository,
    PaymentWebhookEventsRepository,
    BillingAuditLogsRepository,
    OpenPositionsRepository,
    UsersBillingDayRepository,
    ProviderPriceSnapshotsRepository,
    ScriptsRepository,
    ScriptPayloadsRepository,
    ContributorJobRunsRepository,
    AddonsRepository,
    AddonMetersRepository,
    SubscriptionAddonsRepository,
    SubscriptionConfigChangesRepository,
    ServicePlansRepository,
    ServicePlanMetersRepository,
    ServiceTypeMetersRepository,
    ServiceTypesRepository,
    ReservedHostnamesRepository,
    SubscriptionItemsRepository,
    SubscriptionsRepository,
    PublicWithdrawalRequestsRepository,
    MetersRepository,
    UsageRecordsRepository,
    CustomerProfilesRepository,
    EmployeeProfilesRepository,
    EmployeeNumberSequencesRepository,
    SupplierProfilesRepository,
    SupplierContractsRepository,
    SupplierInvoicesRepository,
    SupplierInvoiceLineItemsRepository,
    SupplierNumberSequencesRepository,
    SupplierInvoiceNumberSequencesRepository,
    DatevExportRepository,
    DatevDebtorAccountsRepository,
    DatevCreditorAccountsRepository,
    DatevExportConfigService,
    DatevBookingMapperService,
    DatevDebtorMapperService,
    DatevDebtorAccountService,
    DatevCreditorAccountService,
    DatevCreditorMapperService,
    DatevExtfCsvService,
    DatevDocumentArchiveService,
    DatevExportService,
    DatevExportJobHandler,
    DatevExportAdminService,
    DatevExportEnabledGuard,
    InvoiceOverdueJobHandler,
    UsersRepository,
    RevokedUserTokensRepository,
    SocketAuthService,
    BillingStatusGateway,
    BillingActionCenterGateway,
    BillingDocumentsActionSource,
    BillingPartnersActionSource,
    BillingOperationsActionSource,
    BillingDeliveryActionSource,
    BillingDunningActionSource,
    BillingSetupActionSource,
    BillingCostCentersActionSource,
    BillingVehiclesActionSource,
    BillingSignaturesActionSource,
    BillingServicesActionSource,
    BillingDomainsActionSource,
    BillingActionCenterRegistrar,
    UserNotificationPreferencesRepository,
    BillingNotificationsGateway,
    LiveGateway,
    BillingInAppNotificationRegistrar,
    TenantUserGuard,
    {
      provide: APP_GUARD,
      useClass: TenantUserGuard,
    },
  ],
  exports: [
    // The Queues page: who may look, what is recorded, and the node agents
    UsersRepository,
    BillingAuditLogsRepository,
    NodeAgentsRepository,
    ScriptDeliveryService,
    ServerTeardownService,
    NodeAgentMaintenanceJobHandler,
    NodeAgentAdminService,
    NodeAgentInstallerService,
    NodeActionsService,
    VehicleRemindersService,
    ProjectCostValuationService,
    ProjectStatisticsService,
    CostCenterLedgerService,
    CostCenterAllocationService,
    DunningService,
    DunningConfigService,
    CollectionService,
    ServiceSuspensionService,
    AccountingCatchUpService,
    AccountingFxService,
    CatalogPricesRepository,
    CatalogPricesService,
    CurrencyPricingService,
    CustomerCurrencyService,
    CustomerCatalogPricingService,
    SubscriptionCurrencyPricingService,
    AccountingProcessorSyncService,
    AccountingConfigService,
    AdminBillNowService,
    AvailabilityService,
    BackorderService,
    BackorderRetryJobHandler,
    BillingScheduleService,
    BillingTenantService,
    TenantsGlobalViewsConfigService,
    BillingSettingsService,
    BillingEmailAttachmentResolver,
    EMAIL_ATTACHMENT_RESOLVER,
    EmailDeliveryService,
    CancellationPolicyService,
    ServiceHostnameDnsService,
    AddonMetricsCollectorService,
    HostnameReservationService,
    InvoiceCreationService,
    InvoiceService,
    InvoiceOverdueJobHandler,
    InvoiceAutoPaymentJobHandler,
    AutoBillingService,
    PaymentOrchestrationService,
    ProvisioningDispatchService,
    ProviderCatalogDispatchService,
    SubscriptionItemServerService,
    PricingService,
    ProviderPricingService,
    SubscriptionService,
    SubscriptionConfigChangeService,
    SubscriptionConfigChangeBillingService,
    ServicePlanPriceRecalcService,
    PublicWithdrawalService,
    UsageService,
    CustomerProfilesService,
    EmployeeProfilesService,
    CustomerTrustScoreService,
    SupplierTrustScoreService,
    EmployeeTrustScoreService,
    SubscriptionBillingJobHandler,
    SubscriptionExpirationJobHandler,
    SubscriptionWithdrawalJobHandler,
    SubscriptionInstantCancelJobHandler,
    SubscriptionProvisioningJobHandler,
    SubscriptionConfigChangeJobHandler,
    PriceRecalcJobHandler,
    MeterCollectJobHandler,
    ContributorCollectJobHandler,
    ContributorMigrationService,
    SubscriptionRenewalReminderJobHandler,
    OpenPositionInvoiceJobHandler,
    OfferExpirationJobHandler,
    DocumentCompletionJobHandler,
    DocumentRemindersJobHandler,
    DocumentExpirationJobHandler,
    ArticleOrdersService,
    OfferFulfillmentJobHandler,
    OfferInvoiceReleaseJobHandler,
    SubscriptionItemUpdateJobHandler,
    EmailService,
    AvailabilitySnapshotsRepository,
    BackordersRepository,
    InvoicesRepository,
    OpenPositionsRepository,
    UsersBillingDayRepository,
    ProviderPriceSnapshotsRepository,
    ServicePlansRepository,
    ServiceTypesRepository,
    ReservedHostnamesRepository,
    SubscriptionItemsRepository,
    SubscriptionsRepository,
    PublicWithdrawalRequestsRepository,
    UsageRecordsRepository,
    CustomerProfilesRepository,
    EmployeeProfilesRepository,
    ProjectsService,
    ProjectsRepository,
    DatevExportJobHandler,
    VatIdValidationJobHandler,
    SpoolerService,
    PostalLetterService,
    DatevExportConfigService,
    BillingContributorHostModule,
    SearchReindexJobHandler,
    StoredFilesBackfillJobHandler,
    BillingSearchModule,
    BillingIdentityEmailBridgeModule,
    BillingIdentityNotificationBridgeModule,
    BillingUpdatesModule,
    ContainerManagerContributorModule,
    DnsManagerContributorModule,
    AntivirusContributorModule,
    UpdateManagerContributorModule,
    NetworkManagerContributorModule,
    InterconnectContributorModule,
  ],
})
export class BillingModule implements OnModuleInit {
  private static extraContributorModules: RegisteredContributorNestModule[] = [];

  static withContributors(extra?: RegisteredContributorNestModule[]): DynamicModule {
    if (extra !== undefined) {
      BillingModule.extraContributorModules = extra;
    }

    const nestModules = resolveContributorNestImports(BillingModule.extraContributorModules);

    return {
      module: BillingModule,
      imports: nestModules,
      exports: [
        ContainerManagerContributorModule,
        AlertManagerContributorModule,
        DnsManagerContributorModule,
        AntivirusContributorModule,
        UpdateManagerContributorModule,
        NetworkManagerContributorModule,
        InterconnectContributorModule,
      ],
    };
  }

  constructor(
    private readonly providerRegistry: ProviderRegistryService,
    private readonly providerModuleRegistry: ProviderModuleRegistryService,
    private readonly dynamicLoader: DynamicProviderLoaderService,
    private readonly trustScoreProviderRegistry: TrustScoreProviderRegistry,
    private readonly internalBillingTrustScoreProvider: InternalBillingTrustScoreProvider,
    private readonly internalSupplierTrustScoreProvider: InternalSupplierTrustScoreProvider,
    private readonly internalEmployeeTrustScoreProvider: InternalEmployeeTrustScoreProvider,
    private readonly accountSecurityTrustScoreProvider: AccountSecurityTrustScoreProvider,
    private readonly addonModuleRegistry: AddonModuleRegistryService,
    private readonly integratedStackRegistry: IntegratedStackRegistryService,
    private readonly scriptModuleRegistry: ScriptModuleRegistryService,
    private readonly contributorJobRegistry: ContributorJobRegistryService,
  ) {}

  async onModuleInit(): Promise<void> {
    await registerDynamicProviderMetadata({
      envKey: 'DYNAMIC_BILLING_PROVIDER_METADATA',
      criticality: 'optional',
      register: (metadata) => this.providerRegistry.register(metadata),
      dynamicLoader: this.dynamicLoader,
      loggerContext: 'ProviderRegistryService',
    });

    await registerDynamicProviders<BillingProviderModule>({
      envKey: 'DYNAMIC_BILLING_PROVIDER_MODULES',
      criticality: 'optional',
      register: (module) => this.providerModuleRegistry.register(module),
      dynamicLoader: this.dynamicLoader,
      loggerContext: 'ProviderModuleRegistryService',
    });

    await registerDynamicProviders<BillingAddonModule>({
      envKey: 'DYNAMIC_ADDON_MODULES',
      criticality: 'optional',
      register: (module) => this.addonModuleRegistry.register(module),
      dynamicLoader: this.dynamicLoader,
      loggerContext: 'AddonModuleRegistryService',
    });

    await registerDynamicProviders<IntegratedStackModule>({
      envKey: 'DYNAMIC_INTEGRATED_STACK_MODULES',
      criticality: 'optional',
      register: (module) => this.integratedStackRegistry.register(module, { external: true }),
      dynamicLoader: this.dynamicLoader,
      loggerContext: 'IntegratedStackRegistryService',
    });

    await registerDynamicProviders<ScriptModule>({
      envKey: 'DYNAMIC_SCRIPT_MODULES',
      criticality: 'optional',
      register: (module) => this.scriptModuleRegistry.register(module),
      dynamicLoader: this.dynamicLoader,
      loggerContext: 'ScriptModuleRegistryService',
    });

    this.contributorJobRegistry.rebuild();

    this.trustScoreProviderRegistry.register(this.internalBillingTrustScoreProvider);
    this.trustScoreProviderRegistry.register(this.internalSupplierTrustScoreProvider);
    this.trustScoreProviderRegistry.register(this.internalEmployeeTrustScoreProvider);
    this.trustScoreProviderRegistry.register(this.accountSecurityTrustScoreProvider);
  }
}
