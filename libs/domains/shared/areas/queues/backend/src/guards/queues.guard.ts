import { type CanActivate, type ExecutionContext, Inject, Injectable } from '@nestjs/common';
import type { Request } from 'express';

import { QUEUES_ACCESS } from '../constants/queues.tokens';
import type { QueuesAccess } from '../types/queues-area.types';

/** A queue holds the jobs of all tenants, so not every administrator may look at it. */
@Injectable()
export class QueuesGuard implements CanActivate {
  constructor(@Inject(QUEUES_ACCESS) private readonly access: QueuesAccess) {}

  canActivate(context: ExecutionContext): boolean {
    return this.access.isAllowed(context.switchToHttp().getRequest<Request>());
  }
}
