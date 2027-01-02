import type { CanActivateFn, Route } from '@angular/router';
import { buildPageTitle } from '@forepath/decabill/frontend/util-configuration';
import { defineDecabillAreaUi, navigationUi } from '@forepath/decabill/frontend/util-contributor-host';
import { provideEffects } from '@ngrx/effects';
import { provideState } from '@ngrx/store';

import { filesNavigation } from './labels/files-navigation.labels';
import { FILES_SETTING_LABELS } from './labels/files-settings.labels';
import { FilesService } from './services/files.service';
import * as fileExplorerEffects from './state/file-explorer/file-explorer.effects';
import { FileExplorerFacade } from './state/file-explorer/file-explorer.facade';
import { FILE_EXPLORER_STATE, fileExplorerReducer } from './state/file-explorer/file-explorer.reducer';

/** Stored files of all areas and whether they are authentic. */
export default defineDecabillAreaUi({
  key: 'files',
  displayName: () => $localize`:@@files-page-title:File explorer`,
  labels: { settings: FILES_SETTING_LABELS },
  contributes: [navigationUi(filesNavigation)],
});

/** The file explorer. The application decides who may open it. */
export function createFilesRoutes(canActivate: CanActivateFn[], path = 'administration/file-explorer'): Route[] {
  return [
    {
      path,
      canActivate,
      title: () => buildPageTitle($localize`:@@files-page-title:File explorer`),
      providers: [
        FilesService,
        FileExplorerFacade,
        provideState(FILE_EXPLORER_STATE, fileExplorerReducer),
        provideEffects({ ...fileExplorerEffects }),
      ],
      loadComponent: () =>
        import('./pages/file-explorer-page/file-explorer-page.component').then((m) => m.FileExplorerPageComponent),
    },
  ];
}
