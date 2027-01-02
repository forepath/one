import {
  AGENSTRA_EVENTS,
  IN_APP_NOTICE_SOURCE,
  IN_APP_RECIPIENT_SOURCE,
  IN_APP_VIEWER_SOURCE,
  PROVIDER_NOTICES,
} from '@agenstra/notifications-api';
import { defineAgenstraArea } from '@forepath/agenstra/backend/util-contributor-host';
import { ClientEntity, ClientUserEntity, UserEntity } from '@forepath/identity/backend';
import { EMAIL_DELIVERY, EVENT_DELIVERY, IN_APP_DELIVERY } from '@forepath/notification-delivery-api';
import { provideApi } from '@forepath/shared/backend/util-contributors';
import { TypeOrmModule } from '@nestjs/typeorm';

import { IDENTITY_BRIDGE } from './constants/identity-bridge.constants';
import { NoticeRecipientsRepository } from './repositories/notice-recipients.repository';
import { AgenstraEventsService } from './services/agenstra-events.service';
import { InAppNoticesService } from './services/in-app-notices.service';
import { InAppRecipientsService } from './services/in-app-recipients.service';
import { InAppViewersService } from './services/in-app-viewers.service';
import { ProviderNoticesService } from './services/provider-notices.service';

export default defineAgenstraArea({
  key: 'notifications',
  requires: [EVENT_DELIVERY, EMAIL_DELIVERY, IN_APP_DELIVERY],
  provides: [
    provideApi(AGENSTRA_EVENTS, AgenstraEventsService),
    provideApi(PROVIDER_NOTICES, ProviderNoticesService),
    provideApi(IN_APP_NOTICE_SOURCE, InAppNoticesService),
    provideApi(IN_APP_RECIPIENT_SOURCE, InAppRecipientsService),
    provideApi(IN_APP_VIEWER_SOURCE, InAppViewersService),
  ],
  imports: [TypeOrmModule.forFeature([UserEntity, ClientUserEntity, ClientEntity]), IDENTITY_BRIDGE],
  providers: [NoticeRecipientsRepository],
});
