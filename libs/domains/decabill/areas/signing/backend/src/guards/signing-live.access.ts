import { UserRole } from '@forepath/shared/backend/util-access';
import type { LiveAccess, LiveViewer } from '@forepath/shared/backend/util-live';
import { Injectable } from '@nestjs/common';

/** Like the list of keys: only administrators. */
@Injectable()
export class SigningLiveAccess implements LiveAccess {
  canReadAll({ roles }: LiveViewer): boolean {
    return roles.includes(UserRole.ADMIN);
  }

  async readersOf(): Promise<ReadonlyMap<string, readonly string[]>> {
    return new Map();
  }
}
