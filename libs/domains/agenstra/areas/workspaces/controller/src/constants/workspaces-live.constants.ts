import { ClientEntity, ClientUserEntity } from '@forepath/identity/backend';
import { live, liveEntity } from '@forepath/shared/backend/util-live';

import { WorkspacesLiveAccess } from '../guards/workspaces-live.access';

/**
 * Workspaces and who may use them. What their computers offer is saved with queries, so `IsolationObservationsService`
 * sends these notices itself.
 */
export const WORKSPACES_LIVE = live('workspaces', {
  access: WorkspacesLiveAccess,
  scope: 'clients:read',
  entities: [liveEntity(ClientEntity), liveEntity(ClientUserEntity, { idColumn: 'clientId' })],
});
