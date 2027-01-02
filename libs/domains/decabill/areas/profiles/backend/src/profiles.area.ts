import {
  CUSTOMERS,
  CUSTOMER_CURRENCIES,
  CUSTOMER_EMAIL_LANGUAGES,
  CUSTOMER_REFERENCES,
  CUSTOMER_TAX_PROFILES,
  CUSTOMER_VAT_ID_JOBS,
  EMPLOYEES,
  REFERENCE_LOOKUP,
  SUPPLIERS,
  TRUST_SCORES,
} from '@decabill/profiles-api';
import { SEARCH_INDEX_SOURCES } from '@decabill/search-api';
import { defineDecabillArea, QUICK_SEARCH_SOURCES } from '@forepath/decabill/backend/util-contributor-host';
import { listen, provideApi } from '@forepath/shared/backend/util-contributors';

import { CUSTOMERS_LIVE, EMPLOYEES_LIVE, REFERENCES_LIVE, SUPPLIERS_LIVE } from './constants/profiles-live.constants';
import { PROFILE_SCOPES } from './constants/profiles.scopes';
import { TRUST_RECOMPUTE_EVENTS } from './constants/trust-recompute.constants';
import { customerQuickSearchSources } from './contributions/customers.quick-search';
import { employeeQuickSearchSources } from './contributions/employees.quick-search';
import { supplierQuickSearchSources } from './contributions/suppliers.quick-search';
import { AdminCustomerProfilesController } from './controllers/admin-customer-profiles.controller';
import { AdminCustomerReferencesController } from './controllers/admin-customer-references.controller';
import { AdminEmployeeProfilesController } from './controllers/admin-employee-profiles.controller';
import { AdminSupplierProfilesController } from './controllers/admin-supplier-profiles.controller';
import { CustomerProfilesController } from './controllers/customer-profiles.controller';
import { CustomerReferencesController } from './controllers/customer-references.controller';
import { EmployeeProfileController } from './controllers/employee-profile.controller';
import { CustomerNumberSequenceEntity } from './entities/customer-number-sequence.entity';
import { CustomerProfileEntity } from './entities/customer-profile.entity';
import { CustomerReferenceEntity } from './entities/customer-reference.entity';
import { EmployeeNumberSequenceEntity } from './entities/employee-number-sequence.entity';
import { EmployeeProfileEntity } from './entities/employee-profile.entity';
import { SupplierNumberSequenceEntity } from './entities/supplier-number-sequence.entity';
import { SupplierProfileEntity } from './entities/supplier-profile.entity';
import { PROFILE_EVENTS } from './events/profiles.events';
import { TrustRecomputeListener } from './events/trust-recompute.listener';
import { vatIdValidationJob } from './jobs/vat-id-validation.job';
import { CustomerNumberSequencesRepository } from './repositories/customer-number-sequences.repository';
import { CustomerProfilesRepository } from './repositories/customer-profiles.repository';
import { CustomerReferencesRepository } from './repositories/customer-references.repository';
import { EmployeeNumberSequencesRepository } from './repositories/employee-number-sequences.repository';
import { EmployeeProfilesRepository } from './repositories/employee-profiles.repository';
import { ProfilesSearchRepository } from './repositories/profiles-search.repository';
import { SupplierNumberSequencesRepository } from './repositories/supplier-number-sequences.repository';
import { SupplierProfilesRepository } from './repositories/supplier-profiles.repository';
import { BuyerProfilesService } from './services/buyer-profiles.service';
import { CustomerCurrencyService } from './services/customer-currency.service';
import { CustomerLanguagesService } from './services/customer-languages.service';
import { CustomerProfileAnswersService } from './services/customer-profile-answers.service';
import { CustomerProfilesAdminService } from './services/customer-profiles-admin.service';
import { CustomerProfilesService } from './services/customer-profiles.service';
import { CustomersService } from './services/customers.service';
import { EmployeeProfilesAdminService } from './services/employee-profiles-admin.service';
import { EmployeeProfilesService } from './services/employee-profiles.service';
import { EmployeeRatesService } from './services/employee-rates.service';
import { ProfileContributionsService } from './services/profile-contributions.service';
import { ProfileEventsService } from './services/profile-events.service';
import { ProfileOverviewService } from './services/profile-overview.service';
import { ProfileVatIdsService } from './services/profile-vat-ids.service';
import { CustomerReferencesService } from './services/references/customer-references.service';
import { ReferenceAnswersService } from './services/references/reference-answers.service';
import { ReferenceLookupService } from './services/references/reference-lookup.service';
import { ReferenceRegistryService } from './services/references/reference-registry.service';
import { RoutingChangeNoticesService } from './services/routing-change-notices.service';
import { RoutingNoticeEmailsService } from './services/routing-notice-emails.service';
import { SupplierProfilesAdminService } from './services/supplier-profiles-admin.service';
import { SupplierProfilesService } from './services/supplier-profiles.service';
import { SuppliersService } from './services/suppliers.service';
import { CustomerTrustScoreService } from './services/trust-scores/customer-trust-score.service';
import { EmployeeTrustScoreService } from './services/trust-scores/employee-trust-score.service';
import { SupplierTrustScoreService } from './services/trust-scores/supplier-trust-score.service';
import { VatIdJobsService } from './services/vat-id-jobs.service';
import { VatIdValidationJobHandlerService } from './services/vat-id-validation-job-handler.service';

/** Customers, suppliers and employees: who they are, how far they are trusted, and the references of customers. */
export default defineDecabillArea({
  key: 'profiles',
  provides: [
    provideApi(CUSTOMERS, CustomersService),
    provideApi(CUSTOMER_CURRENCIES, CustomerCurrencyService),
    provideApi(SUPPLIERS, SuppliersService),
    provideApi(EMPLOYEES, EmployeeProfilesService),
    provideApi(CUSTOMER_REFERENCES, CustomerReferencesService),
    provideApi(REFERENCE_LOOKUP, ReferenceLookupService),
    provideApi(TRUST_SCORES, CustomerTrustScoreService),
    provideApi(CUSTOMER_TAX_PROFILES, BuyerProfilesService),
    provideApi(CUSTOMER_VAT_ID_JOBS, VatIdJobsService),
    provideApi(CUSTOMER_EMAIL_LANGUAGES, CustomerLanguagesService),
  ],
  scopes: PROFILE_SCOPES,
  events: PROFILE_EVENTS,
  listens: TRUST_RECOMPUTE_EVENTS.map((type) => listen(type, TrustRecomputeListener)),
  entities: [
    CustomerProfileEntity,
    CustomerNumberSequenceEntity,
    CustomerReferenceEntity,
    SupplierProfileEntity,
    SupplierNumberSequenceEntity,
    EmployeeProfileEntity,
    EmployeeNumberSequenceEntity,
  ],
  live: [CUSTOMERS_LIVE, SUPPLIERS_LIVE, EMPLOYEES_LIVE, REFERENCES_LIVE],
  queueJobs: [vatIdValidationJob],
  contributes: [
    QUICK_SEARCH_SOURCES([
      ...customerQuickSearchSources(),
      ...supplierQuickSearchSources(),
      ...employeeQuickSearchSources(),
    ]),
    SEARCH_INDEX_SOURCES(ProfilesSearchRepository),
  ],
  controllers: [
    CustomerProfilesController,
    AdminCustomerProfilesController,
    AdminSupplierProfilesController,
    EmployeeProfileController,
    AdminEmployeeProfilesController,
    CustomerReferencesController,
    AdminCustomerReferencesController,
  ],
  providers: [
    CustomerProfilesRepository,
    CustomerNumberSequencesRepository,
    CustomerReferencesRepository,
    SupplierProfilesRepository,
    SupplierNumberSequencesRepository,
    EmployeeProfilesRepository,
    EmployeeNumberSequencesRepository,
    ProfileContributionsService,
    ProfileEventsService,
    ProfileOverviewService,
    ProfileVatIdsService,
    RoutingChangeNoticesService,
    RoutingNoticeEmailsService,
    CustomerProfilesService,
    CustomerProfileAnswersService,
    CustomerProfilesAdminService,
    SupplierProfilesService,
    SupplierProfilesAdminService,
    SupplierTrustScoreService,
    EmployeeProfilesAdminService,
    EmployeeRatesService,
    EmployeeTrustScoreService,
    ReferenceAnswersService,
    ReferenceRegistryService,
    VatIdValidationJobHandlerService,
  ],
});
