import { inject, Injectable } from '@angular/core';
import { Store } from '@ngrx/store';

import type { SettingChange, SettingDraft, SettingsTarget } from '../../types/setting-change.types';

import { SettingsActions } from './settings.actions';
import {
  selectConflict,
  selectDrafts,
  selectIsLoading,
  selectOverview,
  selectPendingKeys,
  selectSettingErrors,
  selectSettingsError,
} from './settings.selectors';

@Injectable()
export class SettingsFacade {
  private readonly store = inject(Store);

  readonly overview = this.store.selectSignal(selectOverview);
  readonly isLoading = this.store.selectSignal(selectIsLoading);
  readonly error = this.store.selectSignal(selectSettingsError);
  readonly drafts = this.store.selectSignal(selectDrafts);
  readonly pendingKeys = this.store.selectSignal(selectPendingKeys);
  readonly settingErrors = this.store.selectSignal(selectSettingErrors);
  readonly conflict = this.store.selectSignal(selectConflict);

  load(target: SettingsTarget | null): void {
    this.store.dispatch(SettingsActions.loadSettings({ target }));
  }

  /** Keeps what was typed. */
  refresh(): void {
    this.store.dispatch(SettingsActions.refreshSettings());
  }

  edit(key: string, draft: SettingDraft): void {
    this.store.dispatch(SettingsActions.editSetting({ key, draft }));
  }

  discard(key: string): void {
    this.store.dispatch(SettingsActions.editSetting({ key, draft: null }));
  }

  refuse(key: string, error: string): void {
    this.store.dispatch(SettingsActions.refuseInput({ key, error }));
  }

  save(change: SettingChange): void {
    this.store.dispatch(SettingsActions.changeSetting({ change }));
  }

  closeConflict(): void {
    this.store.dispatch(SettingsActions.closeConflict());
  }
}
