import { Injectable, inject } from '@angular/core';
import { Store } from '@ngrx/store';
import { take } from 'rxjs';

import type { CustomDataChange } from '../../types/custom-data.types';
import type { CreateAdminCustomerProfileDto, CustomerProfileDto } from '../../types/profile-requests.types';

import {
  createAdminCustomerProfile,
  deleteAdminCustomerProfile,
  loadAdminCustomerProfiles,
  loadAdminCustomerProfileTrustScore,
  recomputeAdminCustomerProfileTrustScore,
  saveAdminCustomerProfileCustomData,
  updateAdminCustomerProfile,
  clearAdminCustomerProfilesMutationError,
} from './admin-customer-profiles.actions';
import {
  selectAdminCustomerProfiles,
  selectAdminCustomerProfilesCreating,
  selectAdminCustomerProfilesCustomDataSaving,
  selectAdminCustomerProfileTrustScoreDetail,
  selectAdminCustomerProfileTrustScoreLoading,
  selectAdminCustomerProfileTrustScoreRefreshing,
  selectAdminCustomerProfilesDeleting,
  selectAdminCustomerProfilesError,
  selectAdminCustomerProfilesMutationError,
  selectAdminCustomerProfilesLoading,
  selectAdminCustomerProfilesPage,
  selectAdminCustomerProfilesPageSize,
  selectAdminCustomerProfilesState,
  selectAdminCustomerProfilesTotal,
  selectAdminCustomerProfilesUpdating,
  selectAdminCustomerProfileConflict,
  selectAdminCustomerProfileRefusal,
  selectAdminCustomerProfileSavedVersion,
} from './admin-customer-profiles.selectors';

@Injectable()
export class AdminCustomerProfilesFacade {
  private readonly store = inject(Store);

  readonly profiles$ = this.store.select(selectAdminCustomerProfiles);
  readonly loading$ = this.store.select(selectAdminCustomerProfilesLoading);
  readonly creating$ = this.store.select(selectAdminCustomerProfilesCreating);
  readonly updating$ = this.store.select(selectAdminCustomerProfilesUpdating);
  readonly deleting$ = this.store.select(selectAdminCustomerProfilesDeleting);
  readonly customDataSaving$ = this.store.select(selectAdminCustomerProfilesCustomDataSaving);
  readonly error$ = this.store.select(selectAdminCustomerProfilesError);
  /** Failed writes (create / update / delete / custom data); `error$` holds load errors only. */
  readonly mutationError$ = this.store.select(selectAdminCustomerProfilesMutationError);
  readonly conflict$ = this.store.select(selectAdminCustomerProfileConflict);
  /** A failed write or a conflict. Either way the dialog stays open. */
  readonly refusal$ = this.store.select(selectAdminCustomerProfileRefusal);
  readonly savedVersion$ = this.store.select(selectAdminCustomerProfileSavedVersion);
  readonly trustScoreDetail$ = this.store.select(selectAdminCustomerProfileTrustScoreDetail);
  readonly trustScoreLoading$ = this.store.select(selectAdminCustomerProfileTrustScoreLoading);
  readonly trustScoreRefreshing$ = this.store.select(selectAdminCustomerProfileTrustScoreRefreshing);
  readonly total$ = this.store.select(selectAdminCustomerProfilesTotal);
  readonly page$ = this.store.select(selectAdminCustomerProfilesPage);
  readonly pageSize$ = this.store.select(selectAdminCustomerProfilesPageSize);

  /** Loads page 1 (or the given page) of the filtered profiles; the page replaces the current rows. */
  loadProfiles(params?: { search?: string; page?: number; pageSize?: number }): void {
    this.store.dispatch(
      loadAdminCustomerProfiles({ search: params?.search, page: params?.page, pageSize: params?.pageSize }),
    );
  }

  /** Loads the same page again after a live notice, without a sign of loading. */
  refresh(): void {
    this.store
      .select(selectAdminCustomerProfilesState)
      .pipe(take(1))
      .subscribe(({ search, page, pageSize }) =>
        this.store.dispatch(loadAdminCustomerProfiles({ search: search ?? undefined, page, pageSize, isQuiet: true })),
      );
  }

  /** Loads another page of the current search (replace-page). */
  loadPage(page: number, pageSize?: number): void {
    this.store
      .select(selectAdminCustomerProfilesState)
      .pipe(take(1))
      .subscribe((state) =>
        this.store.dispatch(
          loadAdminCustomerProfiles({ search: state.search ?? undefined, page, pageSize: pageSize ?? state.pageSize }),
        ),
      );
  }

  createProfile(dto: CreateAdminCustomerProfileDto): void {
    this.store.dispatch(createAdminCustomerProfile({ dto }));
  }

  /** Saves the profile; with `currency` (`null` = tenant default) the billing currency is changed afterwards. */
  updateProfile(id: string, dto: CustomerProfileDto, version: string, currency?: string | null): void {
    this.store.dispatch(
      currency === undefined
        ? updateAdminCustomerProfile({ id, dto, version })
        : updateAdminCustomerProfile({ id, dto, version, currency }),
    );
  }

  deleteProfile(id: string): void {
    this.store.dispatch(deleteAdminCustomerProfile({ id }));
  }

  loadTrustScore(id: string): void {
    this.store.dispatch(loadAdminCustomerProfileTrustScore({ id }));
  }

  recomputeTrustScore(id: string): void {
    this.store.dispatch(recomputeAdminCustomerProfileTrustScore({ id }));
  }

  saveCustomData(id: string, change: CustomDataChange): void {
    this.store.dispatch(saveAdminCustomerProfileCustomData({ id, change }));
  }

  clearMutationError(): void {
    this.store.dispatch(clearAdminCustomerProfilesMutationError());
  }
}
