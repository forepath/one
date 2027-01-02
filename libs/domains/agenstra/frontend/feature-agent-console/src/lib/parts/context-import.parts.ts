import {
  AtlassianContextImportFacade,
  atlassianContextImportReducer,
  clearExternalImportMarkers$,
  createAtlassianConnection$,
  createExternalImportConfig$,
  deleteAtlassianConnection$,
  deleteExternalImportConfig$,
  loadAtlassianConnections$,
  runExternalImportConfig$,
  testAtlassianConnection$,
  updateAtlassianConnection$,
  updateExternalImportConfig$,
} from '@forepath/agenstra/frontend/data-access-agent-console';
import { provideState } from '@ngrx/store';

import type { ConsoleParts } from '../types/console-parts.types';

/** What the area `context-import` adds to the console. */
export function createContextImportParts(): ConsoleParts {
  return {
    connections: [
      {
        path: 'atlassian',
        loadComponent: () =>
          import('../atlassian-import-admin/atlassian-import-admin.component').then(
            (m) => m.AtlassianImportAdminComponent,
          ),
        title: $localize`:@@featureAgentConsole-atlassianConnectionsTitle:Atlassian connections :: Agenstra`,
      },
    ],
    providers: [AtlassianContextImportFacade, provideState('atlassianContextImport', atlassianContextImportReducer)],
    effects: {
      loadAtlassianConnections$,
      createAtlassianConnection$,
      updateAtlassianConnection$,
      deleteAtlassianConnection$,
      testAtlassianConnection$,
      createExternalImportConfig$,
      updateExternalImportConfig$,
      deleteExternalImportConfig$,
      runExternalImportConfig$,
      clearExternalImportMarkers$,
    },
  };
}
