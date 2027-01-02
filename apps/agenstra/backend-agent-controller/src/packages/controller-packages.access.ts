import {
  getUserFromRequest,
  readAdministratorName,
  type RequestWithUser,
  UsersRepository,
} from '@forepath/identity/backend';
import type { PackagesAccess } from '@forepath/packages';
import { Injectable } from '@nestjs/common';
import type { Request } from 'express';

/** Without tenants, every administrator is one of the installation. */
@Injectable()
export class ControllerPackagesAccess implements PackagesAccess {
  constructor(private readonly users: UsersRepository) {}

  /** The sign-in guards have already checked the role. */
  isAllowed(): boolean {
    return true;
  }

  userIdOf(request: Request): string | undefined {
    return getUserFromRequest(request as RequestWithUser).userId;
  }

  async nameOf(request: Request): Promise<string> {
    return await readAdministratorName(request as RequestWithUser, this.users);
  }
}
