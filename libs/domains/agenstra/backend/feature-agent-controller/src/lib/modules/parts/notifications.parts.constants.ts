import { LiveGateway } from '@forepath/identity/backend';

import { ConsoleSessionsService } from '../../contributor-host/console-sessions.service';
import type { ModuleParts } from '../../types/module-parts.types';

/** What the area `notifications` adds to the module. */
export const NOTIFICATIONS_PARTS: ModuleParts = {
  providers: [LiveGateway, ConsoleSessionsService],
  exports: [ConsoleSessionsService],
};
