import { ADMINISTRATIVE_USER_ROLES } from '@forepath/shared/backend/util-access';
import type { LiveAccess, LiveViewer } from '@forepath/shared/backend/util-live';
import { Injectable } from '@nestjs/common';

/** Like the routes of templates and building blocks: administrators and managers. */
@Injectable()
export class DocumentAuthoringLiveAccess implements LiveAccess {
  canReadAll({ roles }: LiveViewer): boolean {
    return ADMINISTRATIVE_USER_ROLES.some((role) => roles.includes(role));
  }

  async readersOf(): Promise<ReadonlyMap<string, readonly string[]>> {
    return new Map();
  }
}
