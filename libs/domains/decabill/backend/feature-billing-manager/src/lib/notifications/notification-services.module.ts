import {
  CONSOLE_SESSIONS,
  EMAIL_ATTACHMENT_SOURCE,
  NOTICE_RULES,
  NOTICE_TARGETS,
  OUTPUT_LANGUAGES_SOURCE,
  RECIPIENT_DIRECTORY,
} from '@decabill/notifications-api';
import { UserEntity, UsersRepository } from '@forepath/identity/backend';
import { Global, Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { ConsoleSessionsService } from '../contributor-host/console-sessions.service';
import { EmailAttachmentsService } from '../contributor-host/email-attachments.service';
import { NoticeTargetsService } from '../contributor-host/notice-targets.service';
import { OutputLanguagesService } from '../contributor-host/output-languages.service';
import { RecipientDirectoryService } from '../contributor-host/recipient-directory.service';
import { CustomerProfileEntity } from '../entities/customer-profile.entity';
import { CustomerReferenceEntity } from '../entities/customer-reference.entity';
import { EmployeeProfileEntity } from '../entities/employee-profile.entity';
import { SubscriptionItemEntity } from '../entities/subscription-item.entity';
import { SubscriptionEntity } from '../entities/subscription.entity';
import { CustomerProfilesRepository } from '../repositories/customer-profiles.repository';
import { EmployeeProfilesRepository } from '../repositories/employee-profiles.repository';
import { SubscriptionItemsRepository } from '../repositories/subscription-items.repository';
import { SubscriptionsRepository } from '../repositories/subscriptions.repository';
import { BillingOutputLanguageService } from '../services/billing-output-language.service';

import { AccountingEventsService } from './accounting/accounting-events.service';
import { CatalogEventsService } from './catalog/catalog-events.service';
import { CloudAccountsEmailsService } from './cloud-accounts/cloud-accounts-emails.service';
import { CloudAccountsEventsService } from './cloud-accounts/cloud-accounts-events.service';
import { CostCentersEventsService } from './cost-centers/cost-centers-events.service';
import { DnsEmailsService } from './dns/dns-emails.service';
import { DnsEventsService } from './dns/dns-events.service';
import { DocumentsEmailsService } from './documents/documents-emails.service';
import { DocumentsEventsService } from './documents/documents-events.service';
import { DunningEmailsService } from './dunning/dunning-emails.service';
import { DunningEventsService } from './dunning/dunning-events.service';
import { InventoryEventsService } from './inventory/inventory-events.service';
import { InvoicesEmailsService } from './invoices/invoices-emails.service';
import { InvoicesEventsService } from './invoices/invoices-events.service';
import { MeteringEventsService } from './metering/metering-events.service';
import { BILLING_NOTICES } from './notification-catalogs.constants';
import { OffersEmailsService } from './offers/offers-emails.service';
import { OffersEventsService } from './offers/offers-events.service';
import { OutputEventsService } from './output/output-events.service';
import { PaymentsEmailsService } from './payments/payments-emails.service';
import { PaymentsEventsService } from './payments/payments-events.service';
import { PlatformEventsService } from './platform/platform-events.service';
import { ProfilesEmailsService } from './profiles/profiles-emails.service';
import { ProfilesEventsService } from './profiles/profiles-events.service';
import { ProjectsEventsService } from './projects/projects-events.service';
import { PromotionsEventsService } from './promotions/promotions-events.service';
import { PurchasingEventsService } from './purchasing/purchasing-events.service';
import { ScriptsEventsService } from './scripts/scripts-events.service';
import { ServersEventsService } from './servers/servers-events.service';
import { ShippingEmailsService } from './shipping/shipping-emails.service';
import { ShippingEventsService } from './shipping/shipping-events.service';
import { ShopEventsService } from './shop/shop-events.service';
import { SubscriptionsEmailsService } from './subscriptions/subscriptions-emails.service';
import { SubscriptionsEventsService } from './subscriptions/subscriptions-events.service';
import { VehiclesEventsService } from './vehicles/vehicles-events.service';

/** Events and emails of each business area, until the areas take theirs along. */
const SERVICES = [
  AccountingEventsService,
  CatalogEventsService,
  CloudAccountsEventsService,
  CloudAccountsEmailsService,
  CostCentersEventsService,
  DnsEventsService,
  DnsEmailsService,
  DocumentsEventsService,
  DocumentsEmailsService,
  DunningEventsService,
  DunningEmailsService,
  InventoryEventsService,
  InvoicesEventsService,
  InvoicesEmailsService,
  MeteringEventsService,
  OffersEventsService,
  OffersEmailsService,
  OutputEventsService,
  PaymentsEventsService,
  PaymentsEmailsService,
  PlatformEventsService,
  ProfilesEventsService,
  ProfilesEmailsService,
  ProjectsEventsService,
  PromotionsEventsService,
  PurchasingEventsService,
  ScriptsEventsService,
  ServersEventsService,
  ShippingEventsService,
  ShippingEmailsService,
  ShopEventsService,
  SubscriptionsEventsService,
  SubscriptionsEmailsService,
  VehiclesEventsService,
];
const TOKENS = [
  { provide: RECIPIENT_DIRECTORY, useExisting: RecipientDirectoryService },
  { provide: NOTICE_TARGETS, useExisting: NoticeTargetsService },
  { provide: NOTICE_RULES, useValue: BILLING_NOTICES },
  { provide: CONSOLE_SESSIONS, useExisting: ConsoleSessionsService },
  { provide: EMAIL_ATTACHMENT_SOURCE, useExisting: EmailAttachmentsService },
  { provide: OUTPUT_LANGUAGES_SOURCE, useExisting: OutputLanguagesService },
];

@Global()
@Module({
  imports: [
    TypeOrmModule.forFeature([
      CustomerProfileEntity,
      CustomerReferenceEntity,
      EmployeeProfileEntity,
      SubscriptionEntity,
      SubscriptionItemEntity,
      UserEntity,
    ]),
  ],
  providers: [
    BillingOutputLanguageService,
    CustomerProfilesRepository,
    EmployeeProfilesRepository,
    SubscriptionItemsRepository,
    SubscriptionsRepository,
    UsersRepository,
    NoticeTargetsService,
    OutputLanguagesService,
    RecipientDirectoryService,
    ConsoleSessionsService,
    EmailAttachmentsService,
    ...TOKENS,
    ...SERVICES,
  ],
  exports: [...TOKENS.map(({ provide }) => provide), ...SERVICES],
})
export class NotificationServicesModule {}
