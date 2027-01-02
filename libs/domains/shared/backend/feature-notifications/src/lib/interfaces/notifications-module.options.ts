import type { EmailSubjectRegistry, EmailTemplateSources } from '@forepath/shared/backend/util-email';
import type { MessageCatalog } from '@forepath/shared/backend/util-i18n';
import type { Request } from 'express';

import type { EmailCompanyFrom } from '../email/resolve-email-company-name';

export type NotificationScopeMode = 'tenant_id' | 'instance';

export interface NotificationsEmailOptions {
  templateRoots: string[];
  /** Templates of areas and contributors, which bring their sources themselves. */
  templates?: EmailTemplateSources;
  emailEventCatalog: readonly string[];
  subjectRegistry: EmailSubjectRegistry;
  /**
   * Message catalog for localized templates (`{{t}}` helper) and subjects. Without it templates render as before
   * (English text in the template files).
   */
  messages?: MessageCatalog;
  /** Output language used when an email carries none (e.g. the tenant default language). */
  resolveDefaultLanguage?: () => string | null | undefined;
  /**
   * Brand name for the email header. Prefer a getter so env is read after bootstrap.
   */
  resolveCompanyName?: () => string;
  /**
   * Invoice-style "From" footer. Prefer a getter so env is read after bootstrap.
   */
  resolveCompanyFrom?: () => EmailCompanyFrom | undefined;
}

export interface NotificationsModuleOptions {
  applicationId: string;
  eventCatalog: readonly string[];
  scopeMode: NotificationScopeMode;
  controllerPath: string;
  resolveScopeKey: () => string;
  assertAdmin: (req: Request) => void;
  /** Runs a delivery inside the tenant named by its scope key. Not needed without tenants. */
  runInScope?: <T>(scopeKey: string, work: () => Promise<T>) => Promise<T>;
  email?: NotificationsEmailOptions;
}
