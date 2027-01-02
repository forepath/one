import type { ContributorState } from '@forepath/shared/frontend/util-contributor-ui';
import { provideEffects } from '@ngrx/effects';
import { provideState } from '@ngrx/store';

import { BackupManagerService } from '../services/backup-manager.service';
import { BackupRequestsService } from '../services/backup-requests.service';
import * as backupManagerEffects from '../state/backup-manager/backup-manager.effects';
import { BackupManagerFacade } from '../state/backup-manager/backup-manager.facade';
import { backupManagerReducer } from '../state/backup-manager/backup-manager.reducer';

import { BACKUP_MODULE_KEY } from './backup-manager.constants';

/** Everything that the tab and the pages need, loaded with the first of them. */
export const BACKUP_MANAGER_STATE: ContributorState = [
  BackupManagerService,
  BackupRequestsService,
  BackupManagerFacade,
  provideState(BACKUP_MODULE_KEY, backupManagerReducer),
  provideEffects(backupManagerEffects),
];
