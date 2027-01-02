import { InjectionToken } from '@angular/core';

/** Where the settings are. Every application sets it. */
export interface SettingsEnvironment {
  /** Without a slash at the end. */
  apiUrl: string;
  /** Path below `apiUrl`, such as `admin/settings`. */
  basePath: string;
}

export const SETTINGS_ENVIRONMENT = new InjectionToken<SettingsEnvironment>('SETTINGS_ENVIRONMENT');
