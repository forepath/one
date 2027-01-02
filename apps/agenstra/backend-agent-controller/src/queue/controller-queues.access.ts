import { readAdministratorName, type RequestWithUser, UserRole, UsersRepository } from '@forepath/identity/backend';
import { INSTANCE_SCOPE_KEY } from '@forepath/notification-delivery-api';
import type { QueuesAccess } from '@forepath/queues';
import type { LiveViewer } from '@forepath/shared/backend/util-live';
import { Injectable } from '@nestjs/common';
import type { Request } from 'express';

/** Without tenants, every administrator may see the queues. */
@Injectable()
export class ControllerQueuesAccess implements QueuesAccess {
  constructor(private readonly users: UsersRepository) {}

  /** The sign-in guards have already checked the role. */
  isAllowed(): boolean {
    return true;
  }

  canWatch({ roles }: LiveViewer): boolean {
    return roles.includes(UserRole.ADMIN);
  }

  liveScopes(): readonly string[] {
    return [INSTANCE_SCOPE_KEY];
  }

  async nameOf(request: Request): Promise<string> {
    return await readAdministratorName(request as RequestWithUser, this.users);
  }
}
