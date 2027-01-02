import type {
  EmailAttachments,
  InAppNotices,
  InAppNotificationRecipientResolver,
  InAppViewers,
} from '@forepath/notification-delivery-api';
import type { EmailSubjectRegistry, EmailTemplateSources } from '@forepath/shared/backend/util-email';
import type { MessageCatalog } from '@forepath/shared/backend/util-i18n';
import type { ApiToken } from '@forepath/shared/shared/util-contributor-contract';
import type { Request } from 'express';

export interface NotificationEmailOptions {
  templateRoots: string[];
  /** Templates of areas and contributors, which bring their sources themselves. */
  templates?: EmailTemplateSources;
  emailEventCatalog: readonly string[];
  subjectRegistry: EmailSubjectRegistry;
  /** Texts of the templates and subjects, together with those of the sign-in emails. */
  messages?: MessageCatalog;
  /** Language of emails that have none. */
  resolveDefaultLanguage?: () => string | null | undefined;
}

export interface NotificationDeliveryOptions {
  applicationId: string;
  /** Events that webhooks can subscribe to. Those of areas and contributors are added. */
  eventCatalog: readonly string[];
  scopeMode: 'tenant_id' | 'instance';
  /** Path of the webhook routes. */
  controllerPath: string;
  resolveScopeKey: () => string;
  assertAdmin: (request: Request) => void;
  /** The account of a request. Nobody for the static credential. */
  userIdOf: (request: Request) => string | undefined;
  /** Runs a delivery inside the tenant named by its scope key. Not needed without tenants. */
  runInScope?: <T>(scopeKey: string, work: () => Promise<T>) => Promise<T>;
  /** Emails next to those of the sign-in, which every application has. */
  email?: Partial<NotificationEmailOptions>;
  /** Names under which the application offers what only it knows. */
  recipients: ApiToken<InAppNotificationRecipientResolver>;
  viewers: ApiToken<InAppViewers>;
  notices: ApiToken<InAppNotices>;
  attachments?: ApiToken<EmailAttachments>;
  /** Most changes of the own notices per address and minute. */
  historyWritesPerMinute?: number;
}

/** The options together with everything that is registered. */
export interface ResolvedDeliveryOptions extends NotificationDeliveryOptions {
  email: NotificationEmailOptions;
}
