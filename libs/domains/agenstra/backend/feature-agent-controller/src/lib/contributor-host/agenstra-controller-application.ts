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

import { AGENSTRA_PAT_SCOPES } from '../auth/agenstra-pat.scopes';
import { CONTROLLER_SETTINGS } from '../constants/controller-settings.catalog';
import { AGENSTRA_NOTIFICATION_EVENTS } from '../notifications/agenstra-notification.events';

import { acceptAssistantConfigurations } from './register-assistant-configuration';
import { acceptBrowserPages } from './register-browser-page';
import { acceptCloudProviders } from './register-cloud-provider';
import { acceptContextImports } from './register-context-import';
import { acceptDeploymentPipelines } from './register-deployment-pipeline';
import { acceptSearchRecords } from './register-search-records';

/** What contributors can add to the agent controller. */
export const AGENSTRA_CONTROLLER_APPLICATION = defineContributorApplication({
  id: 'agenstra-controller',
  apiVersions: AGENSTRA_HOST_API_VERSIONS,
  families: AGENSTRA_CONTRIBUTOR_FAMILIES,
  accepts: [
    acceptCloudProviders,
    acceptDeploymentPipelines,
    acceptContextImports,
    acceptAssistantConfigurations,
    acceptSearchRecords,
    acceptBrowserPages,
  ],
  tablePrefix: ({ key }) => `${key.replaceAll('-', '_')}_`,
});

/** Checks the areas and contributors of the agent controller and puts them in order, before anything starts. */
export function checkControllerRegistrations(
  builtIn: readonly Registration[],
  external: readonly ExternalRegistration[] = [],
): RegistrationSet {
  const logger = new Logger('Contributors');

  return checkRegistrations({
    application: AGENSTRA_CONTROLLER_APPLICATION,
    builtIn,
    external,
    hostScopes: AGENSTRA_PAT_SCOPES,
    hostEvents: AGENSTRA_NOTIFICATION_EVENTS,
    hostSettings: CONTROLLER_SETTINGS.map(({ key }) => key),
    onWarning: ({ key, message }) => logger.warn(`The contributor "${key}" ${message}`),
  });
}
