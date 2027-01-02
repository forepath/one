import { DOCUMENTS_ADMIN_SCOPE, DOCUMENTS_API } from '@decabill/documents-api';
import { FILES_API } from '@decabill/files-api';
import { CUSTOMER_EMAILS, NOTIFICATIONS_API } from '@decabill/notifications-api';
import {
  DELIVERABLE_DOCUMENTS,
  DeliverableDocumentType,
  LETTERS_ADMIN_SCOPE,
  OUTPUT_API,
  POSTAL_PROVIDERS,
  SPOOL_KINDS,
  SPOOLER_ADMIN_SCOPE,
  SpoolJobKind,
} from '@decabill/output-api';
import { AUDIT_LOGS, CAPABILITIES, DOCUMENT_BRANDING, ISSUER_PROFILES } from '@decabill/platform-api';
import { CUSTOMERS } from '@decabill/profiles-api';
import { SIGNING_API } from '@decabill/signing-api';
import { defineDecabillArea } from '@forepath/decabill/backend/util-contributor-host';
import { provideApi } from '@forepath/shared/backend/util-contributors';

import { OUTPUT_SETTINGS } from './constants/output.settings';
import { SPOOL_JOBS_LIVE } from './constants/spool-jobs-live.constants';
import { SPOOLER_QUEUE } from './constants/spooler-queue.tokens';
import { DEFAULT_SEND_SCOPE } from './constants/spooler.constants';
import { DocumentSendSpool } from './contributions/document-send.spool';
import { SignedDocumentDelivery } from './contributions/signed-document.delivery';
import { SignedDocumentSpool } from './contributions/signed-document.spool';
import { AdminDocumentDeliveryController } from './controllers/admin-document-delivery.controller';
import { AdminSpoolerController } from './controllers/admin-spooler.controller';
import { PostalWebhookController } from './controllers/postal-webhook.controller';
import { PostalLetterEntity } from './entities/postal-letter.entity';
import { SpoolJobOutputEntity } from './entities/spool-job-output.entity';
import { SpoolJobEntity } from './entities/spool-job.entity';
import { OUTPUT_EVENTS } from './events/output.events';
import { spoolerJob } from './jobs/spooler.job';
import { PostalLettersRepository } from './repositories/postal-letters.repository';
import { SpoolJobsRepository } from './repositories/spool-jobs.repository';
import { DeliverableDocumentsService } from './services/deliverable-documents.service';
import { DocumentDeliveryService } from './services/document-delivery.service';
import { ExportArchiveService } from './services/export-archive.service';
import { LetterPdfService } from './services/letter-pdf.service';
import { LetterStatusService } from './services/letter-status.service';
import { LettersCapabilitiesService } from './services/letters-capabilities.service';
import { OutputApiService } from './services/output-api.service';
import { OutputEventsService } from './services/output-events.service';
import { PostalLettersService } from './services/postal-letters.service';
import { PostalProvidersService } from './services/postal-providers.service';
import { PreferredLettersService } from './services/preferred-letters.service';
import { SignedDocumentPrintsService } from './services/signed-document-prints.service';
import { SpoolJobPermissionsService } from './services/spool-job-permissions.service';
import { SpoolKindsService } from './services/spool-kinds.service';
import { SpoolerQueueService } from './services/spooler-queue.service';
import { SpoolerService } from './services/spooler.service';

export default defineDecabillArea({
  key: 'output',
  requires: [
    DOCUMENTS_API,
    FILES_API,
    SIGNING_API,
    NOTIFICATIONS_API,
    CUSTOMER_EMAILS,
    AUDIT_LOGS,
    ISSUER_PROFILES,
    DOCUMENT_BRANDING,
    CUSTOMERS,
  ],
  provides: [provideApi(OUTPUT_API, OutputApiService), provideApi(POSTAL_PROVIDERS, PostalProvidersService)],
  settings: OUTPUT_SETTINGS,
  scopes: [LETTERS_ADMIN_SCOPE, SPOOLER_ADMIN_SCOPE],
  events: OUTPUT_EVENTS,
  entities: [PostalLetterEntity, SpoolJobEntity, SpoolJobOutputEntity],
  live: [SPOOL_JOBS_LIVE],
  queueJobs: [spoolerJob],
  contributes: [
    CAPABILITIES(LettersCapabilitiesService),
    // The permissions depend on the document that is sent
    SPOOL_KINDS({ kind: SpoolJobKind.DOCUMENT_SEND, scopes: [DEFAULT_SEND_SCOPE], handler: DocumentSendSpool }),
    SPOOL_KINDS({
      kind: SpoolJobKind.SIGNED_DOCUMENT,
      scopes: [DOCUMENTS_ADMIN_SCOPE],
      handler: SignedDocumentSpool,
    }),
    DELIVERABLE_DOCUMENTS({
      type: DeliverableDocumentType.SIGNED_DOCUMENT,
      title: 'Signed document',
      scope: DOCUMENTS_ADMIN_SCOPE,
      source: SignedDocumentDelivery,
    }),
  ],
  controllers: [AdminDocumentDeliveryController, AdminSpoolerController, PostalWebhookController],
  providers: [
    { provide: SPOOLER_QUEUE, useClass: SpoolerQueueService },
    PostalLettersRepository,
    SpoolJobsRepository,
    DeliverableDocumentsService,
    DocumentDeliveryService,
    DocumentSendSpool,
    ExportArchiveService,
    LetterPdfService,
    LetterStatusService,
    LettersCapabilitiesService,
    OutputEventsService,
    PostalLettersService,
    PreferredLettersService,
    SignedDocumentDelivery,
    SignedDocumentPrintsService,
    SignedDocumentSpool,
    SpoolJobPermissionsService,
    SpoolKindsService,
    SpoolerService,
  ],
});
