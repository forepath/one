import type { InstalledPackage } from '@forepath/packages-api';
import { createActionGroup, emptyProps, props } from '@ngrx/store';

export const PackagesActions = createActionGroup({
  source: 'Packages',
  events: {
    'Load Packages': emptyProps(),
    'Load Packages Success': props<{ packages: InstalledPackage[] }>(),
    'Load Packages Failure': props<{ error: string }>(),
    'Confirm Package': props<{ checksum: string }>(),
    'Confirm Package Success': emptyProps(),
    'Confirm Package Failure': props<{ error: string }>(),
  },
});
