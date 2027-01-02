import { AUDIT_LOGS, type AuditLogsApi } from '@decabill/platform-api';
import { SEARCH_INDEX, type SearchIndexApi } from '@forepath/search-index-api';
import { getTenantIdOrDefault } from '@forepath/shared/backend/util-http-context';
import { Inject, Injectable, Optional } from '@nestjs/common';

import type { DocumentEntity } from '../entities/document.entity';
import { mapDocumentToSearchDocument } from '../utils/documents-search-document.utils';

/** Keeps the audit log and the search index up to date with what people change. */
@Injectable()
export class DocumentTrailService {
  constructor(
    @Inject(AUDIT_LOGS) private readonly auditLog: AuditLogsApi,
    @Optional() @Inject(SEARCH_INDEX) private readonly search?: SearchIndexApi,
  ) {}

  async record(
    process: string,
    message: string,
    document: DocumentEntity,
    adminUserId?: string,
    context: Record<string, unknown> = {},
  ): Promise<void> {
    await this.auditLog.log({
      process,
      level: 'info',
      message,
      userId: document.customerUserId ?? undefined,
      context: {
        ...context,
        adminUserId,
        documentId: document.id,
        number: document.number,
        tenantId: getTenantIdOrDefault(),
      },
    });
  }

  index(document: DocumentEntity): void {
    this.search?.scheduleUpsert('documents', mapDocumentToSearchDocument(document));
  }

  removeFromIndex(documentId: string): void {
    this.search?.scheduleDelete('documents', documentId);
  }
}
