import { inject, Injectable } from '@angular/core';
import type { Observable } from 'rxjs';

import type { BackupChange, BackupChangeResults, BackupRequest, BackupValues } from '../types/backup-requests.types';

import { BackupManagerService } from './backup-manager.service';

/** Sends what the state asks for to the right address. */
@Injectable()
export class BackupRequestsService {
  private readonly backups = inject(BackupManagerService);

  load(request: BackupRequest): Observable<BackupValues[keyof BackupValues]> {
    const { admin } = request;

    switch (request.kind) {
      case 'overview':
        return this.backups.getOverview(request.subscriptionId, request.itemId, admin);
      case 'contentOptions':
        return this.backups.getContentOptions(request.subscriptionId, request.itemId, admin);
      case 'planTargets':
      case 'targets':
        return this.backups.listTargets(admin, request.userId);
      case 'services':
        return this.backups.listServices(admin, request.userId);
      case 'backups':
        return this.backups.listBackups(request.query, admin);
      case 'restores':
        return this.backups.listRestores(request.query, admin);
      case 'backup':
      case 'restorable':
        return this.backups.getBackup(request.id, admin);
      case 'restore':
        return this.backups.getRestore(request.id, admin);
      case 'folder':
        return this.backups.listFolder(request.backupId, request.path, null, admin);
    }
  }

  change(change: BackupChange): Observable<BackupChangeResults[keyof BackupChangeResults]> {
    switch (change.kind) {
      case 'retrySetup':
        return this.backups.retrySetup(change.subscriptionId, change.itemId, change.admin);
      case 'savePlan':
        return this.backups.savePlan(change.subscriptionId, change.itemId, change.planId, change.plan, change.admin);
      case 'runPlan':
        return this.backups.runPlan(change.subscriptionId, change.itemId, change.planId, change.admin);
      case 'deletePlan':
        return this.backups.deletePlan(change.subscriptionId, change.itemId, change.planId, change.admin);
      case 'createRecoveryKit':
        return this.backups.createRecoveryKit(change.subscriptionId, change.itemId, change.confirmation);
      case 'saveTarget':
        return change.targetId === null
          ? this.backups.createTarget(change.input, change.admin)
          : this.backups.updateTarget(change.targetId, change.input, change.admin);
      case 'setDefaultTarget':
        return this.backups.setDefaultTarget(change.targetId, change.admin);
      case 'deleteTarget':
        return this.backups.deleteTarget(change.targetId, change.admin);
      case 'testTarget':
        return this.backups.testTarget(change.targetId, change.subscriptionItemId, change.admin);
      case 'cancelBackup':
        return this.backups.cancelBackup(change.backupId, change.admin);
      case 'deleteBackup':
        return this.backups.deleteBackup(change.backupId, change.keepData, change.admin);
      case 'startRestore':
        return this.backups.startRestore(change.backupId, change.input, change.admin);
      case 'cancelRestore':
        return this.backups.cancelRestore(change.restoreId, change.admin);
    }
  }
}
