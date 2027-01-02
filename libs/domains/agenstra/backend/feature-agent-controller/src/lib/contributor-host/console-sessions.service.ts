import type { ConsoleSession, ConsoleSessions } from '@agenstra/notifications-api';
import {
  isAdministrativeRole,
  isMachineSocketUser,
  normalizeConsoleUserRole,
  SocketAuthService,
  UsersRepository,
} from '@forepath/identity/backend';
import { Injectable } from '@nestjs/common';

import { ClientsService } from '../services/clients.service';

/** People with a session of the console. Access tokens, the static credential and locked users are refused. */
@Injectable()
export class ConsoleSessionsService implements ConsoleSessions {
  constructor(
    private readonly socketAuthService: SocketAuthService,
    private readonly usersRepository: UsersRepository,
    private readonly clientsService: ClientsService,
  ) {}

  async find({ authorization, transport }: Parameters<ConsoleSessions['find']>[0]): Promise<ConsoleSession | null> {
    // Without the option `websocket` the service already refuses access tokens
    const session = await this.socketAuthService.validateAndGetUser(authorization, undefined, {
      transportSocket: transport,
    });

    if (!session || session.isApiKeyAuth || isMachineSocketUser(session) || !session.userId) return null;

    const { userId, amr } = session;
    // The role in the token can be older than the one of the account
    const user = await this.usersRepository.findById(userId);

    if (!user || user.lockedAt) return null;

    const role = normalizeConsoleUserRole(user.role);
    const isStaff = isAdministrativeRole(role);

    return {
      userId,
      isStaff,
      workspaceIds: isStaff ? [] : await this.clientsService.getAccessibleClientIds(userId, role, false, { amr }),
    };
  }
}
