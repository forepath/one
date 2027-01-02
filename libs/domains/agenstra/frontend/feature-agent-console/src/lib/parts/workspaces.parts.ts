import {
  addClientUser$,
  ClientsFacade,
  clientsReducer,
  createClient$,
  deleteClient$,
  deleteProvisionedServer$,
  loadClient$,
  loadClients$,
  loadMoreClients$,
  loadClientsRailPage$,
  reloadClientsRailPage$,
  resolveActiveClient$,
  loadClientUsers$,
  loadProvisioningProviders$,
  loadServerInfo$,
  loadServerInfoAfterProvisioning$,
  loadServerTypes$,
  loadLocations$,
  provisionServer$,
  refreshClientIsolation$,
  pingListedClients$,
  pingClients$,
  removeClientUser$,
  setActiveClient$,
  updateClient$,
} from '@forepath/agenstra/frontend/data-access-agent-console';
import { provideState } from '@ngrx/store';

import type { ConsoleParts } from '../types/console-parts.types';

/** What the area `workspaces` adds to the console. */
export function createWorkspacesParts(): ConsoleParts {
  return {
    providers: [ClientsFacade, provideState('clients', clientsReducer)],
    effects: {
      loadClients$,
      loadMoreClients$,
      loadClientsRailPage$,
      reloadClientsRailPage$,
      resolveActiveClient$,
      loadClient$,
      loadClientUsers$,
      addClientUser$,
      removeClientUser$,
      createClient$,
      updateClient$,
      deleteClient$,
      setActiveClient$,
      loadProvisioningProviders$,
      loadServerTypes$,
      loadLocations$,
      provisionServer$,
      loadServerInfo$,
      loadServerInfoAfterProvisioning$,
      deleteProvisionedServer$,
      refreshClientIsolation$,
      pingListedClients$,
      pingClients$,
    },
  };
}
