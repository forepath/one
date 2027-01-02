import { Injectable, inject } from '@angular/core';
import { Store } from '@ngrx/store';
import { take } from 'rxjs';

import type { CustomDataChange } from '../../types/custom-data.types';
import type { SupplierProfileDto } from '../../types/profile-requests.types';

import {
  createAdminSupplierProfile,
  deleteAdminSupplierProfile,
  loadAdminSupplierProfiles,
  saveAdminSupplierProfileCustomData,
  updateAdminSupplierProfile,
  clearAdminSupplierProfilesMutationError,
} from './admin-supplier-profiles.actions';
import {
  selectAdminSupplierProfiles,
  selectAdminSupplierProfilesCreating,
  selectAdminSupplierProfilesCustomDataSaving,
  selectAdminSupplierProfilesDeleting,
  selectAdminSupplierProfilesError,
  selectAdminSupplierProfilesMutationError,
  selectAdminSupplierProfilesLoading,
  selectAdminSupplierProfilesPage,
  selectAdminSupplierProfilesPageSize,
  selectAdminSupplierProfilesState,
  selectAdminSupplierProfilesTotal,
  selectAdminSupplierProfilesUpdating,
  selectAdminSupplierProfileConflict,
  selectAdminSupplierProfileRefusal,
} from './admin-supplier-profiles.selectors';

@Injectable()
export class AdminSupplierProfilesFacade {
  private readonly store = inject(Store);

  readonly profiles$ = this.store.select(selectAdminSupplierProfiles);
  readonly loading$ = this.store.select(selectAdminSupplierProfilesLoading);
  readonly creating$ = this.store.select(selectAdminSupplierProfilesCreating);
  readonly updating$ = this.store.select(selectAdminSupplierProfilesUpdating);
  readonly deleting$ = this.store.select(selectAdminSupplierProfilesDeleting);
  readonly customDataSaving$ = this.store.select(selectAdminSupplierProfilesCustomDataSaving);
  readonly error$ = this.store.select(selectAdminSupplierProfilesError);
  /** Failed writes (create / update / delete / custom data); `error$` holds load errors only. */
  readonly mutationError$ = this.store.select(selectAdminSupplierProfilesMutationError);
  readonly conflict$ = this.store.select(selectAdminSupplierProfileConflict);
  /** A failed write or a conflict. Either way the dialog stays open. */
  readonly refusal$ = this.store.select(selectAdminSupplierProfileRefusal);
  readonly total$ = this.store.select(selectAdminSupplierProfilesTotal);
  readonly page$ = this.store.select(selectAdminSupplierProfilesPage);
  readonly pageSize$ = this.store.select(selectAdminSupplierProfilesPageSize);

  /** Loads page 1 (or the given page) of the filtered profiles; the page replaces the current rows. */
  loadProfiles(params?: { search?: string; page?: number; pageSize?: number }): void {
    this.store.dispatch(
      loadAdminSupplierProfiles({ search: params?.search, page: params?.page, pageSize: params?.pageSize }),
    );
  }

  /** Loads the same page again after a live notice, without a sign of loading. */
  refresh(): void {
    this.store
      .select(selectAdminSupplierProfilesState)
      .pipe(take(1))
      .subscribe(({ search, page, pageSize }) =>
        this.store.dispatch(loadAdminSupplierProfiles({ search: search ?? undefined, page, pageSize, isQuiet: true })),
      );
  }

  /** Loads another page of the current search (replace-page). */
  loadPage(page: number, pageSize?: number): void {
    this.store
      .select(selectAdminSupplierProfilesState)
      .pipe(take(1))
      .subscribe((state) =>
        this.store.dispatch(
          loadAdminSupplierProfiles({ search: state.search ?? undefined, page, pageSize: pageSize ?? state.pageSize }),
        ),
      );
  }

  createProfile(dto: SupplierProfileDto): void {
    this.store.dispatch(createAdminSupplierProfile({ dto }));
  }

  updateProfile(id: string, dto: SupplierProfileDto, version: string): void {
    this.store.dispatch(updateAdminSupplierProfile({ id, dto, version }));
  }

  deleteProfile(id: string): void {
    this.store.dispatch(deleteAdminSupplierProfile({ id }));
  }

  saveCustomData(id: string, change: CustomDataChange): void {
    this.store.dispatch(saveAdminSupplierProfileCustomData({ id, change }));
  }

  clearMutationError(): void {
    this.store.dispatch(clearAdminSupplierProfilesMutationError());
  }
}
