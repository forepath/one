import {
  ACCOUNT_NUMBERS,
  ACCOUNT_SECURITY,
  CUSTOMER_CHANNELS,
  CUSTOMER_EMAIL_LANGUAGES,
  CUSTOMER_TAX_PROFILES,
  CUSTOMER_VAT_ID_JOBS,
  EMPLOYEE_RATES,
  OFFER_COUNTS,
  PROFILE_CONTRIBUTION_SOURCE,
  PROFILE_DEFAULTS,
  REFERENCE_FILES,
} from '@decabill/profiles-api';
import { BUYER_PROFILES, VAT_ID_JOBS } from '@decabill/tax-currency-api';
import { CUSTOMER_LANGUAGES } from '@forepath/decabill/backend/util-contributor-host';
import type { AreaToken } from '@forepath/shared/shared/util-contributor-contract';
import { type ExistingProvider, Global, Module, type Type } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { BackorderEntity } from '../../entities/backorder.entity';
import { DatevCreditorAccountEntity } from '../../entities/datev-creditor-account.entity';
import { DatevDebtorAccountEntity } from '../../entities/datev-debtor-account.entity';
import { InvoiceEntity } from '../../entities/invoice.entity';
import { PaymentAttemptEntity } from '../../entities/payment-attempt.entity';
import { ReferenceDocumentEntity } from '../../entities/reference-document.entity';
import { SubscriptionEntity } from '../../entities/subscription.entity';
import { SupplierContractEntity } from '../../entities/supplier-contract.entity';
import { SupplierInvoiceEntity } from '../../entities/supplier-invoice.entity';
import { AccountSecurityRepository } from '../../repositories/account-security.repository';
import { BackordersRepository } from '../../repositories/backorders.repository';
import { DatevCreditorAccountsRepository } from '../../repositories/datev-creditor-accounts.repository';
import { DatevDebtorAccountsRepository } from '../../repositories/datev-debtor-accounts.repository';
import { InvoicesRepository } from '../../repositories/invoices.repository';
import { PaymentAttemptsRepository } from '../../repositories/payment-attempts.repository';
import { SubscriptionsRepository } from '../../repositories/subscriptions.repository';
import { SupplierContractsRepository } from '../../repositories/supplier-contracts.repository';
import { SupplierInvoicesRepository } from '../../repositories/supplier-invoices.repository';

import { AccountNumbersService } from './account-numbers.service';
import { AccountsOfProfilesService } from './accounts-of-profiles.service';
import { BackordersOfProfilesService } from './backorders-of-profiles.service';
import { CustomerChannelsService } from './customer-channels.service';
import { DocumentsOfProfilesService } from './documents-of-profiles.service';
import { DunningOfProfilesService } from './dunning-of-profiles.service';
import { EmployeeHourlyRatesService } from './employee-hourly-rates.service';
import { InventoryOfProfilesService } from './inventory-of-profiles.service';
import { InvoicesOfProfilesService } from './invoices-of-profiles.service';
import { OfferCountsService } from './offer-counts.service';
import { OffersOfProfilesService } from './offers-of-profiles.service';
import { PaymentsOfProfilesService } from './payments-of-profiles.service';
import { ProfileContributionSourceService } from './profile-contribution-source.service';
import { ProfileDefaultsService } from './profile-defaults.service';
import { ProjectsOfProfilesService } from './projects-of-profiles.service';
import { PromotionsOfProfilesService } from './promotions-of-profiles.service';
import { PurchasingOfProfilesService } from './purchasing-of-profiles.service';
import { ReferenceFilesService } from './reference-files.service';
import { ShopOfProfilesService } from './shop-of-profiles.service';
import { SubscriptionsOfProfilesService } from './subscriptions-of-profiles.service';
import { VehiclesOfProfilesService } from './vehicles-of-profiles.service';

/** The compiler checks that the service offers everything that the area needs. */
const offer = <T>(token: AreaToken<T>, service: Type<T>): ExistingProvider => ({
  provide: token,
  useExisting: service,
});
/** What others ask for under their own name, and the area has. An area can only offer interfaces of its own. */
const passOn = <T>(token: AreaToken<T>, source: AreaToken<T>): ExistingProvider => ({
  provide: token,
  useExisting: source,
});
const OFFERS = [
  offer(PROFILE_CONTRIBUTION_SOURCE, ProfileContributionSourceService),
  offer(OFFER_COUNTS, OfferCountsService),
  offer(CUSTOMER_CHANNELS, CustomerChannelsService),
  offer(ACCOUNT_NUMBERS, AccountNumbersService),
  offer(EMPLOYEE_RATES, EmployeeHourlyRatesService),
  offer(REFERENCE_FILES, ReferenceFilesService),
  offer(ACCOUNT_SECURITY, AccountSecurityRepository),
  offer(PROFILE_DEFAULTS, ProfileDefaultsService),
  passOn(BUYER_PROFILES, CUSTOMER_TAX_PROFILES),
  passOn(VAT_ID_JOBS, CUSTOMER_VAT_ID_JOBS),
  passOn(CUSTOMER_LANGUAGES, CUSTOMER_EMAIL_LANGUAGES),
];

/**
 * What the area profiles needs from business areas that are still in this library, and what others need from it. It
 * shrinks when they move out.
 */
@Global()
@Module({
  imports: [
    TypeOrmModule.forFeature([
      BackorderEntity,
      DatevCreditorAccountEntity,
      DatevDebtorAccountEntity,
      InvoiceEntity,
      PaymentAttemptEntity,
      ReferenceDocumentEntity,
      SubscriptionEntity,
      SupplierContractEntity,
      SupplierInvoiceEntity,
    ]),
  ],
  providers: [
    AccountNumbersService,
    AccountSecurityRepository,
    AccountsOfProfilesService,
    BackordersOfProfilesService,
    BackordersRepository,
    CustomerChannelsService,
    DatevCreditorAccountsRepository,
    DatevDebtorAccountsRepository,
    DocumentsOfProfilesService,
    DunningOfProfilesService,
    EmployeeHourlyRatesService,
    InventoryOfProfilesService,
    InvoicesOfProfilesService,
    InvoicesRepository,
    OfferCountsService,
    OffersOfProfilesService,
    PaymentAttemptsRepository,
    PaymentsOfProfilesService,
    ProfileContributionSourceService,
    ProfileDefaultsService,
    ProjectsOfProfilesService,
    PromotionsOfProfilesService,
    PurchasingOfProfilesService,
    ReferenceFilesService,
    ShopOfProfilesService,
    SubscriptionsOfProfilesService,
    SubscriptionsRepository,
    SupplierContractsRepository,
    SupplierInvoicesRepository,
    VehiclesOfProfilesService,
    ...OFFERS,
  ],
  exports: OFFERS.map(({ provide }) => provide),
})
export class ProfilesHostModule {}
