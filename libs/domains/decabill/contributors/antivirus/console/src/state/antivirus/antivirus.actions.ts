import { createAction, props } from '@ngrx/store';

import type {
  AntivirusOverview,
  AntivirusQuarantineEntry,
  AntivirusRequest,
  AntivirusScanDetail,
  AntivirusSelection,
} from '../../types/antivirus.types';

export const enterAntivirus = createAction(
  '[Antivirus] Enter',
  props<{ subscriptionId: string; itemId: string; adminMode?: boolean }>(),
);

/** Reloads status and scans (`silent`: polling or after an action, no spinner). */
export const loadAntivirusOverview = createAction('[Antivirus] Load Overview', props<{ silent?: boolean }>());
export const loadAntivirusOverviewSuccess = createAction(
  '[Antivirus] Load Overview Success',
  props<{ overview: AntivirusOverview }>(),
);
export const loadAntivirusOverviewFailure = createAction(
  '[Antivirus] Load Overview Failure',
  props<{ error: string }>(),
);

/** Opens a section of the list in the details column (null: back to the list). */
export const selectAntivirusSection = createAction(
  '[Antivirus] Select Section',
  props<{ selection: AntivirusSelection | null }>(),
);

export const loadAntivirusScan = createAction('[Antivirus] Load Scan', props<{ scanId: string; silent?: boolean }>());
export const loadAntivirusScanSuccess = createAction(
  '[Antivirus] Load Scan Success',
  props<{ scan: AntivirusScanDetail }>(),
);
export const loadAntivirusScanFailure = createAction('[Antivirus] Load Scan Failure', props<{ error: string }>());

export const loadAntivirusQuarantine = createAction('[Antivirus] Load Quarantine', props<{ silent?: boolean }>());
export const loadAntivirusQuarantineSuccess = createAction(
  '[Antivirus] Load Quarantine Success',
  props<{ entries: AntivirusQuarantineEntry[] }>(),
);
export const loadAntivirusQuarantineFailure = createAction(
  '[Antivirus] Load Quarantine Failure',
  props<{ error: string }>(),
);

/** Runs a mutation (`key` marks the pending button). */
export const runAntivirusRequest = createAction(
  '[Antivirus] Run Request',
  props<{ request: AntivirusRequest; key: string }>(),
);
export const antivirusRequestSuccess = createAction(
  '[Antivirus] Request Success',
  props<{ request: AntivirusRequest; notice?: string | null; scanId?: string | null }>(),
);
export const antivirusRequestFailure = createAction('[Antivirus] Request Failure', props<{ error: string }>());
export const clearAntivirusNotice = createAction('[Antivirus] Clear Notice');

export const clearAntivirus = createAction('[Antivirus] Clear');
