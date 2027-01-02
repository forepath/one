import {
  DELIVERABLE_DOCUMENT_TYPES,
  DeliverableDocumentType,
  LETTERS_ADMIN_SCOPE,
  SPOOL_JOB_KINDS,
  type SpooledJob,
  SpoolJobKind,
} from '@decabill/output-api';
import { getMissingPatScopes } from '@forepath/identity/backend';
import { Injectable } from '@nestjs/common';

import { DEFAULT_SEND_SCOPE, NOT_FOR_TOKENS } from '../constants/spooler.constants';
import type { SpoolJobVisibility } from '../types/spool-job-visibility.types';

import { DeliverableDocumentsService } from './deliverable-documents.service';
import { SpoolKindsService } from './spool-kinds.service';

type JobSubject = Pick<SpooledJob, 'kind' | 'documentType' | 'payload'>;

const INVOICE = DeliverableDocumentType.INVOICE;

/**
 * What access tokens need for a job in addition to `spooler:admin`: the permissions of the route that created it. So
 * the spooler never gives a token a file, or sends a document for it, that it could not have asked for itself.
 */
@Injectable()
export class SpoolJobPermissionsService {
  constructor(
    private readonly kinds: SpoolKindsService,
    private readonly documents: DeliverableDocumentsService,
  ) {}

  listScopes({ kind, documentType, payload }: JobSubject): readonly string[] {
    const found = this.kinds.find(kind);

    if (!found) return NOT_FOR_TOKENS;

    if (kind !== SpoolJobKind.DOCUMENT_SEND) return found.scopes;

    const scope = this.scopeOfDocument(documentType);

    if (!scope) return NOT_FOR_TOKENS;

    return payload?.['channel'] === 'letter' ? [scope, LETTERS_ADMIN_SCOPE] : [scope];
  }

  getVisibility(granted: readonly string[]): SpoolJobVisibility {
    const isAllowed = (scopes: readonly string[]): boolean => getMissingPatScopes(granted, [...scopes]).length === 0;
    const ownScopeDocumentTypes = DELIVERABLE_DOCUMENT_TYPES.filter(
      (type) => this.scopeOfDocument(type) !== DEFAULT_SEND_SCOPE,
    );

    return {
      kinds: SPOOL_JOB_KINDS.filter(
        (kind) => kind !== SpoolJobKind.DOCUMENT_SEND && isAllowed(this.listScopes({ kind, payload: {} })),
      ),
      sendDocumentTypes: [INVOICE, ...ownScopeDocumentTypes].filter((documentType) =>
        isAllowed(this.listScopes({ kind: SpoolJobKind.DOCUMENT_SEND, documentType, payload: {} })),
      ),
      ownScopeDocumentTypes,
      letters: isAllowed([LETTERS_ADMIN_SCOPE]),
    };
  }

  /** `null` when the area of the document is missing. */
  private scopeOfDocument(type: string | null | undefined): string | null {
    if (!type || !(DELIVERABLE_DOCUMENT_TYPES as readonly string[]).includes(type)) return DEFAULT_SEND_SCOPE;

    return this.documents.find(type)?.scope ?? null;
  }
}
