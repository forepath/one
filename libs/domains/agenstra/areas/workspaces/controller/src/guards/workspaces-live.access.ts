import { isAdministrativeRole } from '@forepath/shared/backend/util-access';
import type { LiveAccess, LiveViewer } from '@forepath/shared/backend/util-live';
import { Injectable } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';

import { ClientsRepository } from '../repositories/clients.repository';

/** The same rule as for the list: administrators see everything, but not with an access token. */
@Injectable()
export class WorkspacesLiveAccess implements LiveAccess {
  /** The read rules live in a module of their own, which does not see the repositories of the area. */
  constructor(private readonly moduleRef: ModuleRef) {}

  canReadAll({ roles, usesToken }: LiveViewer): boolean {
    return !usesToken && roles.some((role) => isAdministrativeRole(role));
  }

  async readersOf(ids: readonly string[]): Promise<ReadonlyMap<string, readonly string[]>> {
    return await this.moduleRef.get(ClientsRepository, { strict: false }).listReaders(ids);
  }
}
