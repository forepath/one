import type { EmailAttachments } from '@forepath/notification-delivery-api';
import { areaToken } from '@forepath/shared/shared/util-contributor-contract';

import type { ConsoleSessions, NoticeRules } from '../types/notices.types';
import type { NoticeTargets, OutputLanguages, RecipientDirectory } from '../types/recipients.types';

/** What the area needs from others. The application fills them. */
export const RECIPIENT_DIRECTORY = areaToken<RecipientDirectory>('notifications', 'recipient-directory');
export const NOTICE_TARGETS = areaToken<NoticeTargets>('notifications', 'notice-targets');
/** On the server, inject it with the languages of `util-i18n`. */
export const OUTPUT_LANGUAGES_SOURCE = areaToken<OutputLanguages>('notifications', 'output-languages');
/** Which events become messages in the consoles, by the name of the event. */
export const NOTICE_RULES = areaToken<NoticeRules>('notifications', 'notice-rules');
export const CONSOLE_SESSIONS = areaToken<ConsoleSessions>('notifications', 'console-sessions');
/** Documents for emails. */
export const EMAIL_ATTACHMENT_SOURCE = areaToken<EmailAttachments>('notifications', 'email-attachments');
