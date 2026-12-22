import { Injectable, inject } from '@angular/core';
import { Store } from '@ngrx/store';
import { take } from 'rxjs';

import type { CreateAdminEmployeeProfileDto, EmployeeProfileDto } from '../../types/employees.types';

import {
  createAdminEmployeeProfile,
  deleteAdminEmployeeProfile,
  loadAdminEmployeeProfiles,
  saveAdminEmployeeProfileCustomData,
  updateAdminEmployeeProfile,
  clearAdminEmployeeProfilesMutationError,
} from './admin-employee-profiles.actions';
import {
  selectAdminEmployeeProfiles,
  selectAdminEmployeeProfilesCreating,
  selectAdminEmployeeProfilesCustomDataSaving,
  selectAdminEmployeeProfilesDeleting,
  selectAdminEmployeeProfilesError,
  selectAdminEmployeeProfilesMutationError,
  selectAdminEmployeeProfilesLoading,
  selectAdminEmployeeProfilesPage,
  selectAdminEmployeeProfilesPageSize,
  selectAdminEmployeeProfilesState,
  selectAdminEmployeeProfilesTotal,
  selectAdminEmployeeProfilesUpdating,
} from './admin-employee-profiles.selectors';

@Injectable()
export class AdminEmployeeProfilesFacade {
  private readonly store = inject(Store);

  readonly profiles$ = this.store.select(selectAdminEmployeeProfiles);
  readonly loading$ = this.store.select(selectAdminEmployeeProfilesLoading);
  readonly creating$ = this.store.select(selectAdminEmployeeProfilesCreating);
  readonly updating$ = this.store.select(selectAdminEmployeeProfilesUpdating);
  readonly deleting$ = this.store.select(selectAdminEmployeeProfilesDeleting);
  readonly customDataSaving$ = this.store.select(selectAdminEmployeeProfilesCustomDataSaving);
  readonly error$ = this.store.select(selectAdminEmployeeProfilesError);
  /** Failed writes (create / update / delete / custom data); `error$` holds load errors only. */
  readonly mutationError$ = this.store.select(selectAdminEmployeeProfilesMutationError);
  readonly total$ = this.store.select(selectAdminEmployeeProfilesTotal);
  readonly page$ = this.store.select(selectAdminEmployeeProfilesPage);
  readonly pageSize$ = this.store.select(selectAdminEmployeeProfilesPageSize);

  /** Loads page 1 (or the given page) of the filtered profiles; the page replaces the current rows. */
  loadProfiles(params?: { search?: string; page?: number; pageSize?: number }): void {
    this.store.dispatch(
      loadAdminEmployeeProfiles({ search: params?.search, page: params?.page, pageSize: params?.pageSize }),
    );
  }

  /** Loads another page of the current search (replace-page). */
  loadPage(page: number, pageSize?: number): void {
    this.store
      .select(selectAdminEmployeeProfilesState)
      .pipe(take(1))
      .subscribe((state) =>
        this.store.dispatch(
          loadAdminEmployeeProfiles({ search: state.search ?? undefined, page, pageSize: pageSize ?? state.pageSize }),
        ),
      );
  }

  createProfile(dto: CreateAdminEmployeeProfileDto): void {
    this.store.dispatch(createAdminEmployeeProfile({ dto }));
  }

  updateProfile(id: string, dto: EmployeeProfileDto): void {
    this.store.dispatch(updateAdminEmployeeProfile({ id, dto }));
  }

  deleteProfile(id: string): void {
    this.store.dispatch(deleteAdminEmployeeProfile({ id }));
  }

  saveCustomData(id: string, original: Record<string, string>, next: Record<string, string>): void {
    this.store.dispatch(saveAdminEmployeeProfileCustomData({ id, original, next }));
  }

  clearMutationError(): void {
    this.store.dispatch(clearAdminEmployeeProfilesMutationError());
  }
}
