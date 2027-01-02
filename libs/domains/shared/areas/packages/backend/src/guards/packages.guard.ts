import { type CanActivate, type ExecutionContext, Inject, Injectable } from '@nestjs/common';
import type { Request } from 'express';

import { PACKAGES_ACCESS } from '../constants/packages.tokens';
import type { PackagesAccess } from '../types/packages-area.types';

/** A package can read the data of all tenants, so not every administrator may decide about it. */
@Injectable()
export class PackagesGuard implements CanActivate {
  constructor(@Inject(PACKAGES_ACCESS) private readonly access: PackagesAccess) {}

  canActivate(context: ExecutionContext): boolean {
    return this.access.isAllowed(context.switchToHttp().getRequest<Request>());
  }
}
