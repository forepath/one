import type { WorkspaceAccessApi } from '@agenstra/workspaces-api';
import {
  assertWorkspaceManagementAccessForUser,
  canManageWorkspaceConfiguration,
  checkClientAccess,
  type ClientAccessResult,
  ClientUsersRepository,
  ensureClientAccess,
  ensureWorkspaceManagementAccess,
  getUserFromRequest,
  type RequestWithUser,
  usesStaticCredential,
} from '@forepath/identity/backend';
import { isAdministrativeRole, type UserInfoFromRequest, type UserRole } from '@forepath/shared/backend/util-access';
import { ForbiddenException, Injectable } from '@nestjs/common';

import { ClientsRepository } from '../repositories/clients.repository';

/** Who may read, change and remove which workspace. The rules themselves are part of the identity library. */
@Injectable()
export class WorkspaceAccessService implements WorkspaceAccessApi {
  constructor(
    private readonly clients: ClientsRepository,
    private readonly members: ClientUsersRepository,
  ) {}

  async ensureManagementAccess(clientId: string, request: object | undefined): Promise<void> {
    await ensureWorkspaceManagementAccess(this.clients, this.members, clientId, request as RequestWithUser | undefined);
  }

  async ensureReadAccess(clientId: string, request: object | undefined): Promise<void> {
    await ensureClientAccess(this.clients, this.members, clientId, request as RequestWithUser | undefined);
  }

  ensureAdministrator(request: object | undefined): void {
    const { isApiKeyAuth, userRole } = this.getCaller(request);

    if (!isApiKeyAuth && !(userRole && isAdministrativeRole(userRole))) throw new ForbiddenException('Admin only');
  }

  getUserId(request: object | undefined): string | undefined {
    return this.getCaller(request).userId;
  }

  getCaller(request: object | undefined): UserInfoFromRequest {
    return getUserFromRequest((request ?? {}) as RequestWithUser);
  }

  async getAccessibleClientIds(
    userId?: string,
    userRole?: string,
    isApiKeyAuth = false,
    { amr }: { amr?: string[] } = {},
  ): Promise<string[]> {
    const caller = { userId, userRole: userRole as UserRole | undefined, isApiKeyAuth, amr };

    if (this.seesEverything(caller)) return await this.clients.listIds();

    if (!userId || !userRole) return [];

    const memberships = await this.members.findByUserId(userId);

    return [
      ...new Set([...memberships.map(({ clientId }) => clientId), ...(await this.clients.listIdsByCreatorId(userId))]),
    ];
  }

  /** The API key, a trusted certificate, or an installation without accounts. */
  isUnrestricted({ isApiKeyAuth }: UserInfoFromRequest): boolean {
    return isApiKeyAuth || usesStaticCredential();
  }

  /** An access token of an administrator does not see everything. */
  seesEverything(caller: UserInfoFromRequest): boolean {
    return (
      this.isUnrestricted(caller) || (isAdministrativeRole(caller.userRole) && !(caller.amr ?? []).includes('pat'))
    );
  }

  /** Throws `ForbiddenException` unless the caller may read the workspace. */
  async getAccess(clientId: string, caller: UserInfoFromRequest): Promise<ClientAccessResult> {
    const access = await this.checkAccess(clientId, caller);

    if (!access.hasAccess) throw new ForbiddenException('You do not have access to this client');

    return access;
  }

  async assertMayRead(clientId: string, caller: UserInfoFromRequest): Promise<void> {
    if (!this.isUnrestricted(caller)) await this.getAccess(clientId, caller);
  }

  async assertMayChange(clientId: string, caller: UserInfoFromRequest): Promise<void> {
    if (this.isUnrestricted(caller)) return;

    const { userId, userRole, amr } = caller;

    await assertWorkspaceManagementAccessForUser(this.clients, this.members, clientId, userId, userRole, false, {
      amr,
    });
  }

  async mayConfigure(clientId: string, caller: UserInfoFromRequest): Promise<boolean> {
    if (this.isUnrestricted(caller)) return true;

    if (!caller.userId || !caller.userRole) return false;

    return canManageWorkspaceConfiguration(caller, await this.checkAccess(clientId, caller));
  }

  private async checkAccess(
    clientId: string,
    { userId, userRole, isApiKeyAuth, amr }: UserInfoFromRequest,
  ): Promise<ClientAccessResult> {
    return await checkClientAccess(this.clients, this.members, clientId, userId, userRole, isApiKeyAuth, { amr });
  }
}
