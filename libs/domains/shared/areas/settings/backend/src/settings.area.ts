import { SETTINGS, SETTINGS_AREA, SETTINGS_STORE } from '@forepath/settings-api';
import { defineArea, provideApi, type Registration } from '@forepath/shared/backend/util-contributors';
import { live } from '@forepath/shared/backend/util-live';
import { Controller } from '@nestjs/common';

import {
  SETTINGS_CATALOG,
  SETTINGS_LIVE,
  SETTINGS_NOTICES,
  SETTINGS_PERMISSIONS,
  SETTINGS_TABLE,
} from './constants/settings-area.tokens';
import { SettingsController } from './controllers/settings.controller';
import { SettingsLiveAccess } from './guards/settings-live.access';
import { SettingsOverridesRepository } from './repositories/settings-overrides.repository';
import { SettingsService } from './services/settings.service';
import type { SettingsAreaOptions } from './types/settings-area.types';

/** Settings of an application that administrators change in the console. The product brings the table and the rules. */
export function createSettingsArea(options: SettingsAreaOptions): Registration {
  const definition = live(SETTINGS_AREA, { access: SettingsLiveAccess, scope: options.scope });

  for (const decorate of [Controller(options.controllerPath), ...options.decorators]) decorate(SettingsController);

  return defineArea({
    key: SETTINGS_AREA,
    imports: options.imports ?? [],
    provides: [
      provideApi(SETTINGS, SettingsService),
      provideApi(SETTINGS_STORE, SettingsOverridesRepository),
      provideApi(SETTINGS_PERMISSIONS, options.permissions),
    ],
    entities: [options.table.entity],
    live: [definition],
    controllers: [SettingsController],
    providers: [
      { provide: SETTINGS_CATALOG, useValue: options.catalog },
      { provide: SETTINGS_TABLE, useValue: options.table },
      { provide: SETTINGS_NOTICES, useClass: options.notices },
      { provide: SETTINGS_LIVE, useValue: definition },
    ],
  });
}
