import type { CanActivateFn, Route } from '@angular/router';
import { buildPageTitle } from '@forepath/decabill/frontend/util-configuration';
import { defineDecabillAreaUi, navigationUi } from '@forepath/decabill/frontend/util-contributor-host';
import { provideEffects } from '@ngrx/effects';
import { provideState } from '@ngrx/store';

import { outputNavigation } from './labels/output-navigation.labels';
import { OUTPUT_SETTING_LABELS } from './labels/output-settings.labels';
import { outputNotices } from './labels/output.notices';
import * as spoolJobsEffects from './state/spool-jobs/spool-jobs.effects';
import { SpoolJobsFacade } from './state/spool-jobs/spool-jobs.facade';
import { SPOOL_JOBS_STATE, spoolJobsReducer } from './state/spool-jobs/spool-jobs.reducer';

/** Printouts, exports, emails and letters that jobs create and send. */
export default defineDecabillAreaUi({
  key: 'output',
  displayName: () => $localize`:@@output-name:Spooler`,
  labels: { settings: OUTPUT_SETTING_LABELS },
  notices: outputNotices,
  contributes: [navigationUi(outputNavigation)],
});

/** The list of jobs. The application decides who may open it. */
export function createOutputRoutes(canActivate: CanActivateFn[], path = 'administration/spooler'): Route[] {
  return [
    {
      path,
      canActivate,
      title: () => buildPageTitle($localize`:@@output-name:Spooler`),
      providers: [
        SpoolJobsFacade,
        provideState(SPOOL_JOBS_STATE, spoolJobsReducer),
        provideEffects({ ...spoolJobsEffects }),
      ],
      loadComponent: () => import('./pages/spooler-page/spooler-page.component').then((m) => m.SpoolerPageComponent),
    },
  ];
}
