import {
  CUSTOMER_EMAILS,
  IN_APP_NOTICE_SOURCE,
  IN_APP_RECIPIENT_SOURCE,
  IN_APP_VIEWER_SOURCE,
  NOTIFICATIONS_API,
} from '@decabill/notifications-api';
import { defineDecabillArea, NOTICES } from '@forepath/decabill/backend/util-contributor-host';
import { EMAIL_DELIVERY, EVENT_DELIVERY, IN_APP_DELIVERY } from '@forepath/notification-delivery-api';
import { provideApi } from '@forepath/shared/backend/util-contributors';

import { UserNotificationPreferencesController } from './controllers/user-notification-preferences.controller';
import { UserNotificationPreferenceEntity } from './entities/user-notification-preference.entity';
import { NoticeRecipientsRepository } from './repositories/notice-recipients.repository';
import { UserNotificationPreferencesRepository } from './repositories/user-notification-preferences.repository';
import { CustomerEmailsService } from './services/customer-emails.service';
import { InAppNoticesService } from './services/in-app-notices.service';
import { InAppRecipientsService } from './services/in-app-recipients.service';
import { InAppViewersService } from './services/in-app-viewers.service';
import { ModuleNoticesService } from './services/module-notices.service';
import { NoticeAudienceService } from './services/notice-audience.service';
import { NotificationPublisherService } from './services/notification-publisher.service';
import { UserNotificationPreferencesService } from './services/user-notification-preferences.service';

export default defineDecabillArea({
  key: 'notifications',
  requires: [EVENT_DELIVERY, EMAIL_DELIVERY, IN_APP_DELIVERY],
  provides: [
    provideApi(NOTIFICATIONS_API, NotificationPublisherService),
    provideApi(CUSTOMER_EMAILS, CustomerEmailsService),
    provideApi(NOTICES, ModuleNoticesService),
    provideApi(IN_APP_NOTICE_SOURCE, InAppNoticesService),
    provideApi(IN_APP_RECIPIENT_SOURCE, InAppRecipientsService),
    provideApi(IN_APP_VIEWER_SOURCE, InAppViewersService),
  ],
  entities: [UserNotificationPreferenceEntity],
  controllers: [UserNotificationPreferencesController],
  providers: [
    NoticeAudienceService,
    NoticeRecipientsRepository,
    UserNotificationPreferencesRepository,
    UserNotificationPreferencesService,
  ],
});
