import { LiveGateway } from '@forepath/identity/backend';

import { AgenstraInAppViewersService } from '../../notifications/agenstra-in-app-viewers.service';
import type { ModuleParts } from '../../types/module-parts.types';

/** What the area `notifications` adds to the module. */
export const NOTIFICATIONS_PARTS: ModuleParts = {
  providers: [LiveGateway, AgenstraInAppViewersService],
  exports: [AgenstraInAppViewersService],
};
