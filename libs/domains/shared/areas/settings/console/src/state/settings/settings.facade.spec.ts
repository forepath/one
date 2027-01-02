import { TestBed } from '@angular/core/testing';
import { provideState, provideStore, Store } from '@ngrx/store';

import { createTestOverview } from '../../testing/settings.testing';

import { SettingsActions } from './settings.actions';
import { SettingsFacade } from './settings.facade';
import { SETTINGS_STATE, settingsReducer } from './settings.reducer';

describe('SettingsFacade', () => {
  it('passes everything on to the state', () => {
    TestBed.configureTestingModule({
      providers: [provideStore(), provideState(SETTINGS_STATE, settingsReducer), SettingsFacade],
    });
    const facade = TestBed.inject(SettingsFacade);
    const store = TestBed.inject(Store);
    const overview = createTestOverview();
    const change = { key: 'SMTP_HOST', value: 'mail', version: '0', target: { level: 'global' } } as const;

    facade.load(null);
    expect(facade.isLoading()).toBe(true);

    store.dispatch(SettingsActions.loadSettingsSuccess({ overview }));
    facade.refresh();
    expect(facade.overview()).toBe(overview);

    facade.edit('SMTP_HOST', { value: 'mail', version: '0' });
    facade.refuse('SMTP_HOST', 'invalid');
    expect(facade.settingErrors()).toEqual({ SMTP_HOST: 'invalid' });

    facade.save(change);
    expect([facade.pendingKeys(), facade.settingErrors(), facade.error()]).toEqual([['SMTP_HOST'], {}, null]);

    store.dispatch(SettingsActions.changeSettingConflict({ change, current: overview.settings[0] }));
    expect(facade.conflict()).toBe(change);
    facade.closeConflict();
    expect(facade.conflict()).toBeNull();

    facade.discard('SMTP_HOST');
    expect(facade.drafts()).toEqual({});
  });
});
