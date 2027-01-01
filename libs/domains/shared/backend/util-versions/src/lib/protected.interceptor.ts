import { ENTRY_VERSION_HEADER } from '@forepath/shared/backend/util-security';
import { type CallHandler, type ExecutionContext, Injectable, type NestInterceptor } from '@nestjs/common';
import { ModuleRef, Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { from, lastValueFrom, type Observable } from 'rxjs';

import { VersionCheckService } from './version-check.service';
import { PROTECTED_KEY } from './versions.constants';
import type { ProtectedRoute } from './versions.types';

/** Without the header nothing is compared, so that scripts and integrations from before keep working. */
@Injectable()
export class ProtectedInterceptor implements NestInterceptor {
  constructor(
    private readonly reflector: Reflector,
    private readonly moduleRef: ModuleRef,
    private readonly checks: VersionCheckService,
  ) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const { version, id, current } = this.reflector.get<ProtectedRoute>(PROTECTED_KEY, context.getHandler());
    const request = context.switchToHttp().getRequest<Request>();
    const expected = request.header(ENTRY_VERSION_HEADER);
    const entryId = id ? id(request) : request.params['id'];

    if (!expected || typeof entryId !== 'string') return next.handle();

    return from(
      this.checks.run(
        { version, id: entryId, expected },
        () => lastValueFrom(next.handle(), { defaultValue: undefined }),
        () => current(this.moduleRef.get(context.getClass(), { strict: false }), request),
      ),
    );
  }
}
