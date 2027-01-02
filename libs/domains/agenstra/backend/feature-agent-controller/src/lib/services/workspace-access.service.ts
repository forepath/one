import type { WorkspaceAccessApi } from '@forepath/agenstra/backend/util-contributor-host';
import {
  ClientUsersRepository,
  ensureWorkspaceManagementAccess,
  getUserFromRequest,
  type RequestWithUser,
} from '@forepath/identity/backend';
import { isAdministrativeRole } from '@forepath/shared/backend/util-access';
import { ForbiddenException, Injectable } from '@nestjs/common';

import { ClientsRepository } from '../repositories/clients.repository';

/** The checks that the routes of the agent controller use, for routes of contributors. */
@Injectable()
export class WorkspaceAccessService implements WorkspaceAccessApi {
  constructor(
    private readonly clientsRepository: ClientsRepository,
    private readonly clientUsersRepository: ClientUsersRepository,
  ) {}

  async ensureManagementAccess(clientId: string, request: object | undefined): Promise<void> {
    await ensureWorkspaceManagementAccess(
      this.clientsRepository,
      this.clientUsersRepository,
      clientId,
      request as RequestWithUser | undefined,
    );
  }

  ensureAdministrator(request: object | undefined): void {
    const { isApiKeyAuth, userRole } = getUserFromRequest((request ?? {}) as RequestWithUser);

    if (!isApiKeyAuth && !(userRole && isAdministrativeRole(userRole))) throw new ForbiddenException('Admin only');
  }

  findUserId(request: object | undefined): string | undefined {
    return getUserFromRequest((request ?? {}) as RequestWithUser).userId;
  }
}
