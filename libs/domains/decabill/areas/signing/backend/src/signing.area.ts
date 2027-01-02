import { FILES_API } from '@decabill/files-api';
import { SIGNING_API } from '@decabill/signing-api';
import { defineDecabillArea } from '@forepath/decabill/backend/util-contributor-host';
import { provideApi } from '@forepath/shared/backend/util-contributors';

import { SIGNING_LIVE } from './constants/signing-live.constants';
import { SIGNING_SETTINGS } from './constants/signing.settings';
import { AdminSigningKeysController } from './controllers/admin-signing-keys.controller';
import { PublicDocumentVerificationController } from './controllers/public-document-verification.controller';
import { SigningKeyEntity } from './entities/signing-key.entity';
import { SigningKeysRepository } from './repositories/signing-keys.repository';
import { DocumentVerificationService } from './services/document-verification.service';
import { PdfSignatureVerificationService } from './services/pdf-signature-verification.service';
import { PlatformPdfSealService } from './services/platform-pdf-seal.service';
import { SignerSignaturesService } from './services/signer-signatures.service';
import { SigningApiService } from './services/signing-api.service';
import { SigningKeysService } from './services/signing-keys.service';

export default defineDecabillArea({
  key: 'signing',
  requires: [FILES_API],
  provides: [provideApi(SIGNING_API, SigningApiService)],
  settings: SIGNING_SETTINGS,
  entities: [SigningKeyEntity],
  live: [SIGNING_LIVE],
  controllers: [AdminSigningKeysController, PublicDocumentVerificationController],
  providers: [
    SigningKeysRepository,
    SigningKeysService,
    PlatformPdfSealService,
    SignerSignaturesService,
    PdfSignatureVerificationService,
    DocumentVerificationService,
  ],
});
