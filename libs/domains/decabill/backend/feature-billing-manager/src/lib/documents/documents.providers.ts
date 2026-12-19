import { AdminDocumentBuildingBlocksController } from './controllers/admin-document-building-blocks.controller';
import { AdminDocumentDeliveryController } from './controllers/admin-document-delivery.controller';
import { AdminDocumentSigningController } from './controllers/admin-document-signing.controller';
import { AdminDocumentSourcesController } from './controllers/admin-document-sources.controller';
import { AdminDocumentTemplatesController } from './controllers/admin-document-templates.controller';
import { AdminDocumentsController } from './controllers/admin-documents.controller';
import { DocumentSigningController } from './controllers/document-signing.controller';
import { DocumentsController } from './controllers/documents.controller';
import { PublicDocumentSigningController } from './controllers/public-document-signing.controller';
import { DocumentBuildingBlocksRepository } from './repositories/document-building-blocks.repository';
import { DocumentEventsRepository } from './repositories/document-events.repository';
import { DocumentFieldsRepository } from './repositories/document-fields.repository';
import { DocumentLinksRepository } from './repositories/document-links.repository';
import { DocumentNumberSequencesRepository } from './repositories/document-number-sequences.repository';
import { DocumentPartiesRepository } from './repositories/document-parties.repository';
import { DocumentPartySigningRepository } from './repositories/document-party-signing.repository';
import { DocumentSignaturesRepository } from './repositories/document-signatures.repository';
import { DocumentTemplatesRepository } from './repositories/document-templates.repository';
import { DocumentsRepository } from './repositories/documents.repository';
import { ExternalSignersRepository } from './repositories/external-signers.repository';
import { DocumentBuildingBlocksService } from './services/document-building-blocks.service';
import { DocumentCompletionJobHandler } from './services/document-completion.job-handler';
import { DocumentCompletionService } from './services/document-completion.service';
import { DocumentDeliveryClaimsService } from './services/document-delivery-claims.service';
import { DocumentExpirationJobHandler } from './services/document-expiration.job-handler';
import { DocumentLinksService } from './services/document-links.service';
import { DocumentNotificationsService } from './services/document-notifications.service';
import { DocumentPaperService } from './services/document-paper.service';
import { DocumentProtocolService } from './services/document-protocol.service';
import { DocumentRemindersJobHandler } from './services/document-reminders.job-handler';
import { DocumentRenderService } from './services/document-render.service';
import { DocumentSendService } from './services/document-send.service';
import { DocumentSignerAuthService } from './services/document-signer-auth.service';
import { DocumentSigningAccountService } from './services/document-signing-account.service';
import { DocumentSigningService } from './services/document-signing.service';
import { DocumentSourcesService } from './services/document-sources.service';
import { DocumentStampService } from './services/document-stamp.service';
import { DocumentTemplatesService } from './services/document-templates.service';
import { DocumentVariablesService } from './services/document-variables.service';
import { DocumentBuildingBlockResolver } from './services/documents-admin-blocks.service';
import { DocumentPartyResolver } from './services/documents-admin-parties.service';
import { DocumentsAdminService } from './services/documents-admin.service';
import { DocumentsCustomerService } from './services/documents-customer.service';
import { PublicDocumentSigningService } from './services/public-document-signing.service';

/**
 * Providers and controllers of the documents and e-signature feature (registered by BillingModule).
 * Implementing agents add their repositories / services here (one line each, in their section).
 */
export const DOCUMENT_PROVIDERS = [
  DocumentEventsRepository,
  DocumentNumberSequencesRepository,
  DocumentBuildingBlocksRepository,
  DocumentBuildingBlocksService,
  DocumentCompletionJobHandler,
  DocumentCompletionService,
  DocumentStampService,
  DocumentDeliveryClaimsService,
  DocumentLinksService,
  DocumentNotificationsService,
  DocumentPaperService,
  DocumentProtocolService,
  DocumentRenderService,
  DocumentSendService,
  DocumentSignerAuthService,
  DocumentSigningService,
  DocumentSourcesService,
  DocumentTemplatesRepository,
  DocumentTemplatesService,
  DocumentVariablesService,
  DocumentsAdminService,
  DocumentBuildingBlockResolver,
  DocumentPartyResolver,
  DocumentsRepository,
  DocumentPartiesRepository,
  DocumentLinksRepository,
  DocumentFieldsRepository,
  DocumentsCustomerService,
  PublicDocumentSigningService,
  // Signing (agent C1)
  DocumentPartySigningRepository,
  DocumentSignaturesRepository,
  ExternalSignersRepository,
  DocumentSigningAccountService,
  DocumentRemindersJobHandler,
  DocumentExpirationJobHandler,
];

export const DOCUMENT_CONTROLLERS = [
  AdminDocumentDeliveryController,
  AdminDocumentBuildingBlocksController,
  AdminDocumentSigningController,
  AdminDocumentSourcesController,
  AdminDocumentTemplatesController,
  AdminDocumentsController,
  DocumentSigningController,
  DocumentsController,
  PublicDocumentSigningController,
];
