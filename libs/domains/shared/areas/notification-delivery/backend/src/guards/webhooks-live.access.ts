import { UserRole } from '@forepath/shared/backend/util-access';
import type { LiveAccess, LiveViewer } from '@forepath/shared/backend/util-live';
import { Injectable } from '@nestjs/common';

/** Like the list of webhooks: only administrators and managers. */
@Injectable()
export class WebhooksLiveAccess implements LiveAccess {
  canReadAll({ roles }: LiveViewer): boolean {
    return roles.includes(UserRole.ADMIN) || roles.includes(UserRole.MANAGER);
  }

  async readersOf(): Promise<ReadonlyMap<string, readonly string[]>> {
    return new Map();
  }
}
