import { event, eventKey } from '@forepath/shared/backend/util-contributors';

import { APP_INSTALLATION_FAILED_EMAIL } from '../constants/application-store-emails.constants';
import {
  AppInstallationPayload,
  AppRepositorySyncedPayload,
  AppRepositorySyncFailedPayload,
} from '../dto/app-store-events.dto';

/** It ends with the next successful change, or when the application runs again by itself. */
const installationFailedKey = eventKey('app_installation.failed', 'installationId');
const syncFailedKey = eventKey('app_repository.sync_failed', 'repositoryId');
const ACCESS = { scope: 'applications:read', webhook: true } as const;
const INSTALLATION = { ...ACCESS, payload: AppInstallationPayload } as const;
/** `swarmId` takes the place of the service for applications in swarms. */
const PARAMS = ['subscriptionId', 'itemId', 'swarmId', 'installationId', 'app', 'name', 'version'] as const;
const NOTICE = { audience: 'customer', params: PARAMS } as const;
const REPOSITORY = { audience: 'staff', params: ['repositoryId', 'name'] } as const;

export const APP_STORE_EVENTS = [
  event('app_installation.installed', {
    ...INSTALLATION,
    notice: { ...NOTICE, severity: 'success', resolves: installationFailedKey },
  }),
  event('app_installation.updated', {
    ...INSTALLATION,
    notice: {
      ...NOTICE,
      severity: 'success',
      params: [...PARAMS, 'previousVersion'],
      resolves: installationFailedKey,
    },
  }),
  event('app_installation.uninstalled', { ...INSTALLATION, notice: { ...NOTICE, severity: 'info' } }),
  event('app_installation.failed', {
    ...INSTALLATION,
    notice: { ...NOTICE, severity: 'danger', params: [...PARAMS, 'operation'], resolveKey: installationFailedKey },
    email: APP_INSTALLATION_FAILED_EMAIL,
  }),
  event('app_installation.taken_down', { ...INSTALLATION, notice: { ...NOTICE, severity: 'warning' } }),
  event('app_repository.synced', {
    ...ACCESS,
    payload: AppRepositorySyncedPayload,
    // Routine refreshes stay quiet; a sync after a failure ends the failure.
    notice: { ...REPOSITORY, severity: () => null, resolves: syncFailedKey },
  }),
  event('app_repository.sync_failed', {
    ...ACCESS,
    payload: AppRepositorySyncFailedPayload,
    notice: { ...REPOSITORY, severity: 'warning', resolveKey: syncFailedKey },
  }),
];
