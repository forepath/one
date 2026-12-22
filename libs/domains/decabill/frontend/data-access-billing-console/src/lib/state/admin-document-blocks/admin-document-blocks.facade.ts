import { Injectable, inject } from '@angular/core';
import { Store } from '@ngrx/store';
import { take } from 'rxjs';

import type { CreateDocumentBuildingBlockDto, UpdateDocumentBuildingBlockDto } from '../../types/documents.types';

import {
  archiveAdminDocumentBlock,
  clearAdminDocumentBlockSelection,
  createAdminDocumentBlock,
  loadAdminDocumentBlock,
  loadAdminDocumentBlocks,
  loadAdminDocumentBlockVersions,
  publishAdminDocumentBlock,
  unarchiveAdminDocumentBlock,
  updateAdminDocumentBlock,
} from './admin-document-blocks.actions';
import {
  selectAdminDocumentBlockLastCreatedId,
  selectAdminDocumentBlockLoadingDetail,
  selectAdminDocumentBlocks,
  selectAdminDocumentBlocksArchiving,
  selectAdminDocumentBlocksCreating,
  selectAdminDocumentBlocksError,
  selectAdminDocumentBlocksMutationError,
  selectAdminDocumentBlocksIncludeArchived,
  selectAdminDocumentBlocksLoading,
  selectAdminDocumentBlocksPublishing,
  selectAdminDocumentBlocksSaving,
  selectAdminDocumentBlocksState,
  selectAdminDocumentBlocksTotal,
  selectAdminDocumentBlockVersions,
  selectAdminDocumentBlockVersionsLoading,
  selectSelectedAdminDocumentBlock,
} from './admin-document-blocks.selectors';

@Injectable()
export class AdminDocumentBlocksFacade {
  private readonly store = inject(Store);

  getItems$() {
    return this.store.select(selectAdminDocumentBlocks);
  }

  getTotal$() {
    return this.store.select(selectAdminDocumentBlocksTotal);
  }

  getIncludeArchived$() {
    return this.store.select(selectAdminDocumentBlocksIncludeArchived);
  }

  getLoading$() {
    return this.store.select(selectAdminDocumentBlocksLoading);
  }

  getError$() {
    return this.store.select(selectAdminDocumentBlocksError);
  }

  /** Failure of the last create / save / publish / action (`getError$` covers loads only). */
  getMutationError$() {
    return this.store.select(selectAdminDocumentBlocksMutationError);
  }

  getSelected$() {
    return this.store.select(selectSelectedAdminDocumentBlock);
  }

  getLoadingDetail$() {
    return this.store.select(selectAdminDocumentBlockLoadingDetail);
  }

  getVersions$() {
    return this.store.select(selectAdminDocumentBlockVersions);
  }

  getVersionsLoading$() {
    return this.store.select(selectAdminDocumentBlockVersionsLoading);
  }

  getCreating$() {
    return this.store.select(selectAdminDocumentBlocksCreating);
  }

  getSaving$() {
    return this.store.select(selectAdminDocumentBlocksSaving);
  }

  getPublishing$() {
    return this.store.select(selectAdminDocumentBlocksPublishing);
  }

  getArchiving$() {
    return this.store.select(selectAdminDocumentBlocksArchiving);
  }

  getLastCreatedId$() {
    return this.store.select(selectAdminDocumentBlockLastCreatedId);
  }

  /** Loads one page (replace-page) of the filtered list. */
  loadList(params?: { search?: string; page?: number; pageSize?: number; includeArchived?: boolean }): void {
    this.store.dispatch(
      loadAdminDocumentBlocks({
        search: params?.search,
        page: params?.page,
        pageSize: params?.pageSize,
        includeArchived: params?.includeArchived,
      }),
    );
  }

  /** Reloads the current page with the current search and filter. */
  reload(): void {
    this.store
      .select(selectAdminDocumentBlocksState)
      .pipe(take(1))
      .subscribe((state) =>
        this.store.dispatch(
          loadAdminDocumentBlocks({
            search: state.search ?? undefined,
            page: state.page,
            pageSize: state.pageSize,
            includeArchived: state.includeArchived,
          }),
        ),
      );
  }

  load(id: string): void {
    this.store.dispatch(loadAdminDocumentBlock({ id }));
  }

  create(dto: CreateDocumentBuildingBlockDto): void {
    this.store.dispatch(createAdminDocumentBlock({ dto }));
  }

  update(id: string, dto: UpdateDocumentBuildingBlockDto): void {
    this.store.dispatch(updateAdminDocumentBlock({ id, dto }));
  }

  publish(id: string): void {
    this.store.dispatch(publishAdminDocumentBlock({ id }));
  }

  archive(id: string): void {
    this.store.dispatch(archiveAdminDocumentBlock({ id }));
  }

  unarchive(id: string): void {
    this.store.dispatch(unarchiveAdminDocumentBlock({ id }));
  }

  loadVersions(id: string): void {
    this.store.dispatch(loadAdminDocumentBlockVersions({ id }));
  }

  clearSelection(): void {
    this.store.dispatch(clearAdminDocumentBlockSelection());
  }
}
