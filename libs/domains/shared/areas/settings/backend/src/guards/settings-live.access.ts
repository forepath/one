import type { LiveAccess, LiveViewer } from '@forepath/shared/backend/util-live';
import { Inject, Injectable } from '@nestjs/common';

import { SETTINGS_PERMISSIONS } from '../constants/settings-area.tokens';
import type { SettingsPermissions } from '../types/settings-area.types';

/** Whoever may open the page also learns about its changes. Nobody else has a part in it. */
@Injectable()
export class SettingsLiveAccess implements LiveAccess {
  constructor(@Inject(SETTINGS_PERMISSIONS) private readonly permissions: SettingsPermissions) {}

  canReadAll(viewer: LiveViewer): boolean {
    return this.permissions.canWatch(viewer);
  }

  async readersOf(): Promise<ReadonlyMap<string, readonly string[]>> {
    return new Map();
  }
}
