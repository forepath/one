import messageFilters from '@agenstra/message-filters-manager';
import opencode from '@agenstra/opencode-manager';
import type { Registration } from '@forepath/shared/backend/util-contributors';

/** Contributors that are part of the agent manager. Others are installed as packages. */
export const CONTRIBUTORS: readonly Registration[] = [opencode, messageFilters];
