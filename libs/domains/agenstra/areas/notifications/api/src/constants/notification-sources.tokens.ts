import { areaToken } from '@forepath/shared/shared/util-contributor-contract';

import type { ConsoleSessions } from '../types/console-sessions.types';
import type { AgenstraNoticeRules } from '../types/notice-rules.types';

/** What the area needs from others. The application fills them. */
export const NOTICE_RULES = areaToken<AgenstraNoticeRules>('notifications', 'notice-rules');
export const CONSOLE_SESSIONS = areaToken<ConsoleSessions>('notifications', 'console-sessions');
