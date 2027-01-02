import { ADMINISTRATIVE_USER_ROLES } from '@forepath/shared/backend/util-access';
import type { LiveAccess, LiveViewer } from '@forepath/shared/backend/util-live';
import { Injectable } from '@nestjs/common';

/**
 * Administrators and managers see all jobs. Tokens only see some of them, depending on their permissions, and a notice
 * does not say what a job is about. They get none.
 */
@Injectable()
export class SpoolJobsLiveAccess implements LiveAccess {
  canReadAll({ roles, usesToken }: LiveViewer): boolean {
    return !usesToken && ADMINISTRATIVE_USER_ROLES.some((role) => roles.includes(role));
  }

  async readersOf(): Promise<ReadonlyMap<string, readonly string[]>> {
    return new Map();
  }
}
