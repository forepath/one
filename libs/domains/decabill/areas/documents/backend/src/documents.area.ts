import {
  DOCUMENTS_ADMIN_SCOPE,
  DOCUMENTS_API,
  DOCUMENTS_READ_SCOPE,
  DOCUMENTS_WRITE_SCOPE,
  DOCUMENT_TERMS,
  REFERENCE_DOCUMENT_OWNERS,
  REFERENCE_DOCUMENTS,
} from '@decabill/documents-api';
import { FILES_API } from '@decabill/files-api';
import { CUSTOMER_EMAILS, NOTIFICATIONS_API } from '@decabill/notifications-api';
import { ISSUER_PROFILES, AUDIT_LOGS, DOCUMENT_BRANDING, OUTPUT_LANGUAGE, TENANTS } from '@decabill/platform-api';
import {
  CUSTOMER_REFERENCES,
  CUSTOMERS,
  EMPLOYEES,
  PROFILE_CONTRIBUTIONS,
  REFERENCE_LOOKUP,
} from '@decabill/profiles-api';
import { SEARCH_INDEX_SOURCES } from '@decabill/search-api';
import { SIGNING_API } from '@decabill/signing-api';
import { defineDecabillArea, QUICK_SEARCH_SOURCES } from '@forepath/decabill/backend/util-contributor-host';
import { provideApi } from '@forepath/shared/backend/util-contributors';

import { DOCUMENT_AUTHORING_LIVE, DOCUMENTS_LIVE } from './constants/documents-live.constants';
import { DOCUMENTS_SETTINGS } from './constants/documents.settings';
import { documentQuickSearchSources } from './contributions/documents.quick-search';
import { AdminCustomerReferenceDocumentsController } from './controllers/admin-customer-reference-documents.controller';
import { AdminDocumentBuildingBlocksController } from './controllers/admin-document-building-blocks.controller';
import { AdminDocumentSigningController } from './controllers/admin-document-signing.controller';
import { AdminDocumentSourcesController } from './controllers/admin-document-sources.controller';
import { AdminDocumentTemplatesController } from './controllers/admin-document-templates.controller';
import { AdminDocumentTermsController } from './controllers/admin-document-terms.controller';
import { AdminDocumentsController } from './controllers/admin-documents.controller';
import { CustomerReferenceDocumentsController } from './controllers/customer-reference-documents.controller';
import { DocumentSigningController } from './controllers/document-signing.controller';
import { DocumentsController } from './controllers/documents.controller';
import { PublicDocumentSigningController } from './controllers/public-document-signing.controller';
import { DocumentBuildingBlockVersionEntity } from './entities/document-building-block-version.entity';
import { DocumentBuildingBlockEntity } from './entities/document-building-block.entity';
import { DocumentEventEntity } from './entities/document-event.entity';
import { DocumentFieldEntity } from './entities/document-field.entity';
import { DocumentLinkEntity } from './entities/document-link.entity';
import { DocumentNumberSequenceEntity } from './entities/document-number-sequence.entity';
import { DocumentPartyEntity } from './entities/document-party.entity';
import { DocumentSignatureEntity } from './entities/document-signature.entity';
import { DocumentTemplateVersionEntity } from './entities/document-template-version.entity';
import { DocumentTemplateEntity } from './entities/document-template.entity';
import { DocumentEntity } from './entities/document.entity';
import { ExternalSignerEntity } from './entities/external-signer.entity';
import { ReferenceDocumentEntity } from './entities/reference-document.entity';
import { DOCUMENTS_EVENTS } from './events/documents.events';
import { documentCompletionJob } from './jobs/document-completion.job';
import { documentExpirationJob } from './jobs/document-expiration.job';
import { documentRemindersJob } from './jobs/document-reminders.job';
import { DocumentBuildingBlocksRepository } from './repositories/document-building-blocks.repository';
import { DocumentCompletionRepository } from './repositories/document-completion.repository';
import { DocumentDeliveryClaimsRepository } from './repositories/document-delivery-claims.repository';
import { DocumentEventsRepository } from './repositories/document-events.repository';
import { DocumentFieldsRepository } from './repositories/document-fields.repository';
import { DocumentLinksRepository } from './repositories/document-links.repository';
import { DocumentNumberSequencesRepository } from './repositories/document-number-sequences.repository';
import { DocumentPartiesRepository } from './repositories/document-parties.repository';
import { DocumentPartySigningRepository } from './repositories/document-party-signing.repository';
import { DocumentSignaturesRepository } from './repositories/document-signatures.repository';
import { DocumentTemplatesRepository } from './repositories/document-templates.repository';
import { DocumentsIndexRepository } from './repositories/documents-index.repository';
import { DocumentsRepository } from './repositories/documents.repository';
import { ExternalSignersRepository } from './repositories/external-signers.repository';
import { ReferenceDocumentsRepository } from './repositories/reference-documents.repository';
import { CustomerReferenceOwnerService } from './services/customer-reference-owner.service';
import { DocumentBuildingBlockResolverService } from './services/document-building-block-resolver.service';
import { DocumentBuildingBlocksService } from './services/document-building-blocks.service';
import { DocumentCompletionService } from './services/document-completion.service';
import { DocumentDraftsService } from './services/document-drafts.service';
import { DocumentLinksService } from './services/document-links.service';
import { DocumentNotificationsService } from './services/document-notifications.service';
import { DocumentPartyResolverService } from './services/document-party-resolver.service';
import { DocumentReadsService } from './services/document-reads.service';
import { DocumentRecordsService } from './services/document-records.service';
import { DocumentSendService } from './services/document-send.service';
import { DocumentSourcesService } from './services/document-sources.service';
import { DocumentTemplateArchiveService } from './services/document-template-archive.service';
import { DocumentTemplatesService } from './services/document-templates.service';
import { DocumentTermsService } from './services/document-terms.service';
import { DocumentTrailService } from './services/document-trail.service';
import { DocumentVariablesService } from './services/document-variables.service';
import { DocumentsAdminService } from './services/documents-admin.service';
import { DocumentsApiService } from './services/documents-api.service';
import { DocumentsCustomerService } from './services/documents-customer.service';
import { DocumentsEmailsService } from './services/documents-emails.service';
import { DocumentsEventsService } from './services/documents-events.service';
import { DocumentsOfProfilesService } from './services/documents-of-profiles.service';
import { ReferenceDocumentOwnersService } from './services/reference-document-owners.service';
import { ReferenceDocumentsService } from './services/reference-documents.service';
import { DocumentHtmlService } from './services/rendering/document-html.service';
import { DocumentProtocolDetailsService } from './services/rendering/document-protocol-details.service';
import { DocumentProtocolService } from './services/rendering/document-protocol.service';
import { DocumentRenderService } from './services/rendering/document-render.service';
import { DocumentStampService } from './services/rendering/document-stamp.service';
import { DocumentDeadlinesService } from './services/signing/document-deadlines.service';
import { DocumentInvitationsService } from './services/signing/document-invitations.service';
import { DocumentPaperService } from './services/signing/document-paper.service';
import { DocumentSignerAuthService } from './services/signing/document-signer-auth.service';
import { DocumentSigningAccountService } from './services/signing/document-signing-account.service';
import { DocumentSigningSessionsService } from './services/signing/document-signing-sessions.service';
import { DocumentSigningService } from './services/signing/document-signing.service';
import { PublicDocumentSigningService } from './services/signing/public-document-signing.service';

export default defineDecabillArea({
  key: 'documents',
  requires: [
    FILES_API,
    SIGNING_API,
    NOTIFICATIONS_API,
    CUSTOMER_EMAILS,
    AUDIT_LOGS,
    TENANTS,
    ISSUER_PROFILES,
    OUTPUT_LANGUAGE,
    DOCUMENT_BRANDING,
    CUSTOMERS,
    EMPLOYEES,
    CUSTOMER_REFERENCES,
    REFERENCE_LOOKUP,
  ],
  provides: [
    provideApi(DOCUMENTS_API, DocumentsApiService),
    provideApi(REFERENCE_DOCUMENTS, ReferenceDocumentsService),
    provideApi(DOCUMENT_TERMS, DocumentTermsService),
  ],
  settings: DOCUMENTS_SETTINGS,
  scopes: [DOCUMENTS_READ_SCOPE, DOCUMENTS_WRITE_SCOPE, DOCUMENTS_ADMIN_SCOPE],
  events: DOCUMENTS_EVENTS,
  entities: [
    DocumentBuildingBlockVersionEntity,
    DocumentBuildingBlockEntity,
    DocumentEventEntity,
    DocumentFieldEntity,
    DocumentLinkEntity,
    DocumentNumberSequenceEntity,
    DocumentPartyEntity,
    DocumentSignatureEntity,
    DocumentTemplateVersionEntity,
    DocumentTemplateEntity,
    DocumentEntity,
    ExternalSignerEntity,
    ReferenceDocumentEntity,
  ],
  live: [DOCUMENTS_LIVE, DOCUMENT_AUTHORING_LIVE],
  queueJobs: [documentRemindersJob, documentExpirationJob, documentCompletionJob],
  contributes: [
    QUICK_SEARCH_SOURCES(documentQuickSearchSources()),
    SEARCH_INDEX_SOURCES(DocumentsIndexRepository),
    PROFILE_CONTRIBUTIONS(DocumentsOfProfilesService),
    REFERENCE_DOCUMENT_OWNERS(CustomerReferenceOwnerService),
  ],
  controllers: [
    AdminDocumentBuildingBlocksController,
    AdminDocumentSigningController,
    AdminDocumentSourcesController,
    AdminDocumentTemplatesController,
    AdminDocumentTermsController,
    AdminDocumentsController,
    DocumentSigningController,
    DocumentsController,
    PublicDocumentSigningController,
    CustomerReferenceDocumentsController,
    AdminCustomerReferenceDocumentsController,
  ],
  providers: [
    DocumentBuildingBlocksRepository,
    DocumentCompletionRepository,
    DocumentDeliveryClaimsRepository,
    DocumentEventsRepository,
    DocumentFieldsRepository,
    DocumentLinksRepository,
    DocumentNumberSequencesRepository,
    DocumentPartiesRepository,
    DocumentPartySigningRepository,
    DocumentSignaturesRepository,
    DocumentTemplatesRepository,
    DocumentsRepository,
    ExternalSignersRepository,
    ReferenceDocumentsRepository,
    DocumentBuildingBlockResolverService,
    DocumentBuildingBlocksService,
    DocumentCompletionService,
    DocumentLinksService,
    DocumentNotificationsService,
    DocumentPaperService,
    DocumentPartyResolverService,
    DocumentProtocolDetailsService,
    DocumentProtocolService,
    DocumentRecordsService,
    DocumentRenderService,
    DocumentSendService,
    DocumentSignerAuthService,
    DocumentSigningAccountService,
    DocumentDeadlinesService,
    DocumentInvitationsService,
    DocumentSigningSessionsService,
    DocumentSigningService,
    DocumentSourcesService,
    DocumentStampService,
    DocumentHtmlService,
    DocumentTemplateArchiveService,
    DocumentTemplatesService,
    DocumentVariablesService,
    DocumentDraftsService,
    DocumentReadsService,
    DocumentTrailService,
    DocumentsAdminService,
    DocumentsCustomerService,
    DocumentsEmailsService,
    DocumentsEventsService,
    PublicDocumentSigningService,
    ReferenceDocumentOwnersService,
  ],
});
