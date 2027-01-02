import {
  AGENSTRA_CONTRIBUTOR_FAMILIES,
  AGENSTRA_HOST_API_VERSIONS,
} from '@forepath/agenstra/backend/util-contributor-host';
import {
  checkRegistrations,
  defineContributorApplication,
  type ExternalRegistration,
  type Registration,
  type RegistrationSet,
} from '@forepath/shared/backend/util-contributors';
import { Logger } from '@nestjs/common';

import { acceptAiAssistants } from './register-ai-assistant';
import { acceptChatFilters } from './register-chat-filter';

/** What contributors can add to the agent manager. */
export const AGENSTRA_MANAGER_APPLICATION = defineContributorApplication({
  id: 'agenstra-manager',
  apiVersions: AGENSTRA_HOST_API_VERSIONS,
  families: AGENSTRA_CONTRIBUTOR_FAMILIES,
  accepts: [acceptAiAssistants, acceptChatFilters],
  tablePrefix: ({ key }) => `${key.replaceAll('-', '_')}_`,
});

/** Checks the contributors of the agent manager and puts them in order, before anything starts. */
export function checkManagerRegistrations(
  builtIn: readonly Registration[],
  external: readonly ExternalRegistration[] = [],
): RegistrationSet {
  const logger = new Logger('Contributors');

  return checkRegistrations({
    application: AGENSTRA_MANAGER_APPLICATION,
    builtIn,
    external,
    onWarning: ({ key, message }) => logger.warn(`The contributor "${key}" ${message}`),
  });
}
