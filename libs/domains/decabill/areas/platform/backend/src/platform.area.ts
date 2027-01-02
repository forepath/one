import {
  AUDIT_LOGS,
  DOCUMENT_BRANDING,
  ISSUER_PROFILES,
  OUTPUT_LANGUAGE,
  PROVIDER_SETTINGS,
  TENANTS,
} from '@decabill/platform-api';
import { defineDecabillArea } from '@forepath/decabill/backend/util-contributor-host';
import { provideApi } from '@forepath/shared/backend/util-contributors';

import { PLATFORM_SETTINGS } from './constants/platform.settings';
import { AdminCapabilitiesController } from './controllers/admin-capabilities.controller';
import { BillingAuditLogEntity } from './entities/billing-audit-log.entity';
import { PLATFORM_EVENTS } from './events/platform.events';
import { AuditLogsRepository } from './repositories/audit-logs.repository';
import { AuditLogsService } from './services/audit-logs.service';
import { CapabilitiesService } from './services/capabilities.service';
import { DocumentBrandingService } from './services/document-branding.service';
import { IssuerService } from './services/issuer.service';
import { OutputLanguageService } from './services/output-language.service';
import { ProviderSettingsService } from './services/provider-settings.service';
import { TenantsService } from './services/tenants.service';

/** What every other area stands on: tenants, the issuer, languages and the log of administrators. */
export default defineDecabillArea({
  key: 'platform',
  provides: [
    provideApi(AUDIT_LOGS, AuditLogsService),
    provideApi(TENANTS, TenantsService),
    provideApi(ISSUER_PROFILES, IssuerService),
    provideApi(OUTPUT_LANGUAGE, OutputLanguageService),
    provideApi(DOCUMENT_BRANDING, DocumentBrandingService),
    provideApi(PROVIDER_SETTINGS, ProviderSettingsService),
  ],
  settings: PLATFORM_SETTINGS,
  events: PLATFORM_EVENTS,
  entities: [BillingAuditLogEntity],
  controllers: [AdminCapabilitiesController],
  providers: [AuditLogsRepository, CapabilitiesService],
});
