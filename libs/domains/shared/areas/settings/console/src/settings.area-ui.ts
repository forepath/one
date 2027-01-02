import type { CanActivateFn, Route } from '@angular/router';
import { buildPageTitle } from '@forepath/shared/frontend/util-configuration';
import { provideEffects } from '@ngrx/effects';
import { provideState } from '@ngrx/store';

import { SettingsService } from './services/settings.service';
import { settingsEffects } from './state/settings/settings.effects';
import { SettingsFacade } from './state/settings/settings.facade';
import { SETTINGS_STATE, settingsReducer } from './state/settings/settings.reducer';

/** The settings page. The application provides `SETTINGS_ENVIRONMENT`, `SETTINGS_LABELS` and the guards. */
export function createSettingsRoutes(canActivate: CanActivateFn[], path = 'settings'): Route[] {
  return [
    {
      path,
      canActivate,
      title: () => buildPageTitle($localize`:@@featureSettings-pageTitle:Settings`),
      providers: [
        SettingsService,
        SettingsFacade,
        provideState(SETTINGS_STATE, settingsReducer),
        provideEffects(settingsEffects),
      ],
      loadComponent: () => import('./pages/settings-page/settings-page.component').then((m) => m.SettingsPageComponent),
    },
  ];
}
