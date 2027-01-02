import { IDENTITY_EMAIL_MESSAGES } from '@forepath/notification-delivery-api';
import { MessageCatalog } from '@forepath/shared/backend/util-i18n';

import { IDENTITY_EMAIL_EVENTS, IDENTITY_EMAIL_SUBJECTS } from '../constants/identity-emails.constants';
import type {
  NotificationDeliveryOptions,
  ResolvedDeliveryOptions,
} from '../types/notification-delivery-options.types';

import { resolveIdentityEmailTemplateRoots } from './email-template-roots.utils';

/** Adds the emails of the sign-in to those of the application. */
export function withIdentityEmails(options: NotificationDeliveryOptions): ResolvedDeliveryOptions {
  const { templateRoots = [], emailEventCatalog = [], subjectRegistry = {}, messages, ...others } = options.email ?? {};

  return {
    ...options,
    email: {
      ...others,
      templateRoots: [...templateRoots, ...resolveIdentityEmailTemplateRoots()],
      emailEventCatalog: [...emailEventCatalog, ...IDENTITY_EMAIL_EVENTS],
      subjectRegistry: { ...subjectRegistry, ...IDENTITY_EMAIL_SUBJECTS },
      messages: messages ?? new MessageCatalog(IDENTITY_EMAIL_MESSAGES),
    },
  };
}
