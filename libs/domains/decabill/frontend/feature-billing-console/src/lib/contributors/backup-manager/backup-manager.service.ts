import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import type { Environment } from '@forepath/decabill/frontend/util-configuration';
import { ENVIRONMENT } from '@forepath/decabill/frontend/util-configuration';
import type { Observable } from 'rxjs';

import type {
  Backup,
  BackupBrowseEntry,
  BackupContentOptions,
  BackupDetail,
  BackupListQuery,
  BackupPage,
  BackupPlan,
  BackupPlanInput,
  BackupRecoveryKit,
  BackupRestore,
  BackupRestoreInput,
  BackupServiceOverview,
  BackupServiceRow,
  BackupTarget,
  BackupTargetInput,
} from './backup-manager.types';

const id = encodeURIComponent;

/** Backups API of the caller (`backups:read` / `backups:write`) or in admin mode (`backups:admin`, every customer). */
@Injectable({ providedIn: 'root' })
export class BackupManagerService {
  private readonly http = inject(HttpClient);
  private readonly environment = inject<Environment>(ENVIRONMENT);

  private root(admin: boolean): string {
    const api = this.environment.billing.urls.restApi;

    return admin ? `${api}/admin/billing` : api;
  }

  private base(admin: boolean): string {
    return `${this.root(admin)}/contributor/addon/backup-manager`;
  }

  private item(subscriptionId: string, itemId: string, admin: boolean): string {
    return `${this.root(admin)}/subscriptions/${id(subscriptionId)}/items/${id(itemId)}/backup-manager`;
  }

  // ---- Service ----

  overview(subscriptionId: string, itemId: string, admin: boolean): Observable<BackupServiceOverview> {
    return this.http.get<BackupServiceOverview>(this.item(subscriptionId, itemId, admin));
  }

  contentOptions(subscriptionId: string, itemId: string, admin: boolean): Observable<BackupContentOptions> {
    return this.http.get<BackupContentOptions>(`${this.item(subscriptionId, itemId, admin)}/content-options`);
  }

  retrySetup(subscriptionId: string, itemId: string, admin: boolean): Observable<void> {
    return this.http.post<void>(`${this.item(subscriptionId, itemId, admin)}/setup`, {});
  }

  savePlan(
    subscriptionId: string,
    itemId: string,
    planId: string | null,
    plan: BackupPlanInput,
    admin: boolean,
  ): Observable<BackupPlan> {
    const url = `${this.item(subscriptionId, itemId, admin)}/plans`;

    return planId ? this.http.put<BackupPlan>(`${url}/${id(planId)}`, plan) : this.http.post<BackupPlan>(url, plan);
  }

  deletePlan(subscriptionId: string, itemId: string, planId: string, admin: boolean): Observable<void> {
    return this.http.delete<void>(`${this.item(subscriptionId, itemId, admin)}/plans/${id(planId)}`);
  }

  runPlan(subscriptionId: string, itemId: string, planId: string, admin: boolean): Observable<{ id: string }> {
    return this.http.post<{ id: string }>(`${this.item(subscriptionId, itemId, admin)}/plans/${id(planId)}/run`, {});
  }

  /** Customers only; needs the account password (and second factor) for accounts with a local password. */
  recoveryKit(subscriptionId: string, itemId: string, confirmation: object): Observable<BackupRecoveryKit> {
    return this.http.post<BackupRecoveryKit>(`${this.item(subscriptionId, itemId, false)}/recovery-kit`, confirmation);
  }

  // ---- Targets ----

  services(admin: boolean, userId?: string | null): Observable<BackupServiceRow[]> {
    return this.http.get<BackupServiceRow[]>(`${this.base(admin)}/services`, userParams(admin, userId));
  }

  targets(admin: boolean, userId?: string | null): Observable<BackupTarget[]> {
    return this.http.get<BackupTarget[]>(`${this.base(admin)}/targets`, userParams(admin, userId));
  }

  createTarget(input: BackupTargetInput, admin: boolean): Observable<BackupTarget> {
    return this.http.post<BackupTarget>(`${this.base(admin)}/targets`, input);
  }

  updateTarget(
    targetId: string,
    input: Pick<BackupTargetInput, 'name' | 'config' | 'credentials'>,
    admin: boolean,
  ): Observable<BackupTarget> {
    return this.http.put<BackupTarget>(`${this.base(admin)}/targets/${id(targetId)}`, input);
  }

  deleteTarget(targetId: string, admin: boolean): Observable<void> {
    return this.http.delete<void>(`${this.base(admin)}/targets/${id(targetId)}`);
  }

  setDefaultTarget(targetId: string, admin: boolean): Observable<BackupTarget> {
    return this.http.post<BackupTarget>(`${this.base(admin)}/targets/${id(targetId)}/default`, {});
  }

  testTarget(targetId: string, subscriptionItemId: string, admin: boolean): Observable<BackupTarget> {
    return this.http.post<BackupTarget>(`${this.base(admin)}/targets/${id(targetId)}/test`, { subscriptionItemId });
  }

  // ---- Backups and restores ----

  backups(query: BackupListQuery, admin: boolean): Observable<BackupPage<Backup>> {
    return this.http.get<BackupPage<Backup>>(`${this.base(admin)}/backups`, { params: listParams(query, admin) });
  }

  backup(backupId: string, admin: boolean): Observable<BackupDetail> {
    return this.http.get<BackupDetail>(`${this.base(admin)}/backups/${id(backupId)}`);
  }

  cancelBackup(backupId: string, admin: boolean): Observable<void> {
    return this.http.post<void>(`${this.base(admin)}/backups/${id(backupId)}/cancel`, {});
  }

  /** `keepData`: only the entry goes, the data stays on the target. */
  deleteBackup(backupId: string, keepData: boolean, admin: boolean): Observable<void> {
    return this.http.delete<void>(`${this.base(admin)}/backups/${id(backupId)}`, { params: { keepData } });
  }

  browse(
    backupId: string,
    path: string,
    viaItemId: string | null,
    admin: boolean,
  ): Observable<{ path: string; entries: BackupBrowseEntry[]; truncated: boolean }> {
    return this.http.get<{ path: string; entries: BackupBrowseEntry[]; truncated: boolean }>(
      `${this.base(admin)}/backups/${id(backupId)}/browse`,
      { params: { path, ...(viaItemId ? { viaItemId } : {}) } },
    );
  }

  restore(backupId: string, input: BackupRestoreInput, admin: boolean): Observable<BackupRestore> {
    return this.http.post<BackupRestore>(`${this.base(admin)}/backups/${id(backupId)}/restore`, input);
  }

  restores(query: BackupListQuery, admin: boolean): Observable<BackupPage<BackupRestore>> {
    return this.http.get<BackupPage<BackupRestore>>(`${this.base(admin)}/restores`, {
      params: listParams({ ...query, search: undefined }, admin),
    });
  }

  restoreDetail(restoreId: string, admin: boolean): Observable<BackupRestore> {
    return this.http.get<BackupRestore>(`${this.base(admin)}/restores/${id(restoreId)}`);
  }

  cancelRestore(restoreId: string, admin: boolean): Observable<void> {
    return this.http.post<void>(`${this.base(admin)}/restores/${id(restoreId)}/cancel`, {});
  }
}

function userParams(admin: boolean, userId?: string | null): { params?: { userId: string } } {
  return admin && userId ? { params: { userId } } : {};
}

function listParams(query: BackupListQuery, admin: boolean): Record<string, string | number> {
  return {
    ...(query.search ? { search: query.search } : {}),
    ...(query.subscriptionItemId ? { subscriptionItemId: query.subscriptionItemId } : {}),
    ...(admin && query.userId ? { userId: query.userId } : {}),
    limit: query.limit ?? 50,
    offset: query.offset ?? 0,
  };
}
