import type { ConsoleSession, ConsoleSessions } from '@decabill/notifications-api';
import {
  isAdministrativeRole,
  isMachineSocketUser,
  normalizeConsoleUserRole,
  SocketAuthService,
  UsersRepository,
} from '@forepath/identity/backend';
import { Injectable } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';

/** Checks who opens a live connection. */
@Injectable()
export class ConsoleSessionsService implements ConsoleSessions {
  constructor(
    private readonly moduleRef: ModuleRef,
    private readonly users: UsersRepository,
  ) {}

  async find({
    authorization,
    tenantId,
    transport,
  }: Parameters<ConsoleSessions['find']>[0]): Promise<ConsoleSession | null> {
    // Without the option `websocket` the service refuses access tokens itself.
    const session = await this.authentication().validateAndGetUser(authorization, tenantId, {
      transportSocket: transport,
    });

    if (!session?.userId || session.isApiKeyAuth || isMachineSocketUser(session)) return null;

    // The token may be older than a lock or a change of the role.
    const user = await this.users.findByIdForTenant(session.userId, tenantId);

    if (!user || user.lockedAt) return null;

    return { userId: session.userId, isStaff: isAdministrativeRole(normalizeConsoleUserRole(user.role)) };
  }

  /** Taken when needed: it belongs to the billing module, which itself needs the areas to start. */
  private authentication(): SocketAuthService {
    return this.moduleRef.get(SocketAuthService, { strict: false });
  }
}
