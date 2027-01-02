import { IDENTITY_EMAIL_DISPATCHER, IDENTITY_NOTIFICATION_PUBLISHER } from '@forepath/identity/backend';
import type { DynamicModule } from '@nestjs/common';

import { IdentityEmailsService } from '../services/identity-emails.service';
import { IdentityEventsService } from '../services/identity-events.service';

/** The identity library asks for these two under names of its own, everywhere in the application. */
export const IDENTITY_BRIDGE: DynamicModule = {
  module: class IdentityBridge {},
  global: true,
  providers: [
    { provide: IDENTITY_NOTIFICATION_PUBLISHER, useClass: IdentityEventsService },
    { provide: IDENTITY_EMAIL_DISPATCHER, useClass: IdentityEmailsService },
  ],
  exports: [IDENTITY_NOTIFICATION_PUBLISHER, IDENTITY_EMAIL_DISPATCHER],
};
