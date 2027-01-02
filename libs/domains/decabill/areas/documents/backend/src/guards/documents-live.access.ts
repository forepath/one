import { DOCUMENTS_ADMIN_SCOPE } from '@decabill/documents-api';
import { ADMINISTRATIVE_USER_ROLES } from '@forepath/shared/backend/util-access';
import type { LiveAccess, LiveViewer } from '@forepath/shared/backend/util-live';
import { Injectable } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';

import { DocumentsRepository } from '../repositories/documents.repository';

/** Administrators and managers read all documents, customers only those that their own list shows. */
@Injectable()
export class DocumentsLiveAccess implements LiveAccess {
  /** The read rules live in a module of their own, which does not see the repositories of the area. */
  constructor(private readonly moduleRef: ModuleRef) {}

  canReadAll({ roles, usesToken, hasScope }: LiveViewer): boolean {
    return (
      ADMINISTRATIVE_USER_ROLES.some((role) => roles.includes(role)) && (!usesToken || hasScope(DOCUMENTS_ADMIN_SCOPE))
    );
  }

  async readersOf(ids: readonly string[]): Promise<ReadonlyMap<string, readonly string[]>> {
    return await this.moduleRef.get(DocumentsRepository, { strict: false }).listCustomersWhoSee(ids);
  }
}
