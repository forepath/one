import { HttpErrorResponse } from '@angular/common/http';
import type { Store } from '@ngrx/store';
import { firstValueFrom, of, throwError } from 'rxjs';

import type { SettingsService } from '../../services/settings.service';
import { createTestOverview, createTestSetting } from '../../testing/settings.testing';
import type { SettingChange } from '../../types/setting-change.types';

import { SettingsActions } from './settings.actions';
import { settingsEffects } from './settings.effects';

describe('effects of the settings', () => {
  const target = { level: 'tenant', tenantId: 'acme' } as const;
  const store = { select: () => of(target) } as unknown as Store;
  const change: SettingChange = { key: 'SMTP_HOST', value: 'mail', version: '0', target };
  const save = (answer: ReturnType<SettingsService['saveChange']>) =>
    firstValueFrom(
      settingsEffects.changeSetting(of(SettingsActions.changeSetting({ change })), {
        saveChange: () => answer,
      } as unknown as SettingsService),
    );

  it('loads the chosen level, also in the background', async () => {
    const overview = createTestOverview();
    const getOverview = jest.fn(() => of(overview));

    for (const action of [SettingsActions.loadSettings({ target }), SettingsActions.refreshSettings()]) {
      await expect(
        firstValueFrom(settingsEffects.loadSettings(of(action), store, { getOverview } as unknown as SettingsService)),
      ).resolves.toEqual(SettingsActions.loadSettingsSuccess({ overview }));
      expect(getOverview).toHaveBeenLastCalledWith(target);
    }
  });

  it('reports that the settings cannot be loaded', async () => {
    const getOverview = () => throwError(() => new Error('offline'));

    await expect(
      firstValueFrom(
        settingsEffects.loadSettings(of(SettingsActions.refreshSettings()), store, {
          getOverview,
        } as unknown as SettingsService),
      ),
    ).resolves.toEqual(SettingsActions.loadSettingsFailure({ error: 'offline' }));
  });

  it('saves a change, or says why not', async () => {
    const setting = createTestSetting({ value: 'mail' });

    await expect(save(of(setting))).resolves.toEqual(SettingsActions.changeSettingSuccess({ change, setting }));
    await expect(
      save(throwError(() => new HttpErrorResponse({ status: 400, error: { message: ['too short', 'no host'] } }))),
    ).resolves.toEqual(SettingsActions.changeSettingFailure({ change, error: 'too short, no host' }));
  });

  it('brings the saved setting along when somebody else was faster', async () => {
    const current = createTestSetting({ value: 'other' });
    const conflict = new HttpErrorResponse({ status: 409, error: { code: 'ENTRY_CHANGED', current } });

    await expect(save(throwError(() => conflict))).resolves.toEqual(
      SettingsActions.changeSettingConflict({ change, current }),
    );
  });
});
