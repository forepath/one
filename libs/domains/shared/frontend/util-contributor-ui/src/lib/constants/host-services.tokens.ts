import { InjectionToken } from '@angular/core';

import type { ClipboardApi, NotifyApi } from '../types/host-services.types';
import type { SettingsLabels } from '../types/settings-labels.types';

/** Address of the backend, without a slash at the end. */
export const API_URL = new InjectionToken<string>('CONTRIBUTOR_API_URL');
export const NOTIFY = new InjectionToken<NotifyApi>('CONTRIBUTOR_NOTIFY');
export const CLIPBOARD = new InjectionToken<ClipboardApi>('CONTRIBUTOR_CLIPBOARD');
/** Words for the settings of the application and its areas. */
export const SETTINGS_LABELS = new InjectionToken<SettingsLabels>('SETTINGS_LABELS', {
  providedIn: 'root',
  factory: () => ({ categories: {}, settings: {} }),
});
