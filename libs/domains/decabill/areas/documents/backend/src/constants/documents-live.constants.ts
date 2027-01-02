import {
  DOCUMENT_AUTHORING_AREA,
  DOCUMENTS_ADMIN_SCOPE,
  DOCUMENTS_AREA,
  DOCUMENTS_READ_SCOPE,
} from '@decabill/documents-api';
import { live, liveEntity } from '@forepath/shared/backend/util-live';

import { DocumentBuildingBlockEntity } from '../entities/document-building-block.entity';
import { DocumentLinkEntity } from '../entities/document-link.entity';
import { DocumentPartyEntity } from '../entities/document-party.entity';
import { DocumentTemplateEntity } from '../entities/document-template.entity';
import { DocumentEntity } from '../entities/document.entity';
import { DocumentAuthoringLiveAccess } from '../guards/document-authoring-live.access';
import { DocumentsLiveAccess } from '../guards/documents-live.access';

/** Documents with their parties and links. Codes and tokens of signers are not worth a notice. */
export const DOCUMENTS_LIVE = live(DOCUMENTS_AREA, {
  access: DocumentsLiveAccess,
  scope: DOCUMENTS_READ_SCOPE,
  entities: [
    liveEntity(DocumentEntity, { quietColumns: ['completionClaimedAt', 'nextReminderAt'] }),
    liveEntity(DocumentPartyEntity, {
      idColumn: 'documentId',
      quietColumns: [
        'accessTokenExpiresAt',
        'accessTokenHash',
        'confirmationExpiresAt',
        'confirmationMethod',
        'confirmationTokenHash',
        'otpCode',
        'otpExpiresAt',
        'otpFailedAttempts',
      ],
    }),
    liveEntity(DocumentLinkEntity, { idColumn: 'documentId' }),
  ],
});

/** Templates and building blocks. */
export const DOCUMENT_AUTHORING_LIVE = live(DOCUMENT_AUTHORING_AREA, {
  access: DocumentAuthoringLiveAccess,
  scope: DOCUMENTS_ADMIN_SCOPE,
  entities: [liveEntity(DocumentTemplateEntity), liveEntity(DocumentBuildingBlockEntity)],
});
