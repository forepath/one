import {
  ScriptsFacade,
  createScript$,
  deleteScript$,
  loadScript$,
  loadScripts$,
  loadScriptsBatch$,
  scriptsReducer,
  updateScript$,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { buildPageTitle } from '@forepath/decabill/frontend/util-configuration';
import { authGuard } from '@forepath/identity/frontend';
import { provideState } from '@ngrx/store';

import { billingAdminGuard } from '../guards/billing-admin.guard';
import type { ConsoleParts } from '../types/console-parts.types';

/** What the area `scripts` adds to the console: scripts. */
export function createScriptsParts(): ConsoleParts {
  return {
    adminPages: [
      {
        // Renamed from "Cloud-Init configs".
        path: 'cloud-init-configs',
        redirectTo: 'scripts',
        pathMatch: 'full',
      },
      {
        path: 'scripts',
        canActivate: [authGuard, billingAdminGuard],
        loadComponent: () => import('../scripts-page/scripts-page.component').then((m) => m.ScriptsPageComponent),
        title: () => buildPageTitle($localize`:@@featureContainer-scriptsPage:Scripts`),
      },
    ],
    providers: [ScriptsFacade, provideState('scripts', scriptsReducer)],
    effects: { loadScripts$, loadScriptsBatch$, loadScript$, createScript$, updateScript$, deleteScript$ },
  };
}
