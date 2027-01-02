import { Injectable, inject } from '@angular/core';
import type {
  CreateDocumentBuildingBlockDto,
  DocumentBuildingBlockListItem,
  DocumentBuildingBlockResponse,
  DocumentBuildingBlockVersionResponse,
  UpdateDocumentBuildingBlockDto,
} from '@decabill/documents-api';
import { Store } from '@ngrx/store';
import { type Observable, take } from 'rxjs';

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
  selectAdminDocumentBlocksIsConflict,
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

  getItems$(): Observable<DocumentBuildingBlockListItem[]> {
    return this.store.select(selectAdminDocumentBlocks);
  }

  getTotal$(): Observable<number> {
    return this.store.select(selectAdminDocumentBlocksTotal);
  }

  getIncludeArchived$(): Observable<boolean> {
    return this.store.select(selectAdminDocumentBlocksIncludeArchived);
  }

  getLoading$(): Observable<boolean> {
    return this.store.select(selectAdminDocumentBlocksLoading);
  }

  getError$(): Observable<string | null> {
    return this.store.select(selectAdminDocumentBlocksError);
  }

  /** Failure of the last create / save / publish / action (`getError$` covers loads only). */
  getMutationError$(): Observable<string | null> {
    return this.store.select(selectAdminDocumentBlocksMutationError);
  }

  /** Whether somebody else was faster than the last save. */
  getIsConflict$(): Observable<boolean> {
    return this.store.select(selectAdminDocumentBlocksIsConflict);
  }

  getSelected$(): Observable<DocumentBuildingBlockResponse | null> {
    return this.store.select(selectSelectedAdminDocumentBlock);
  }

  getLoadingDetail$(): Observable<boolean> {
    return this.store.select(selectAdminDocumentBlockLoadingDetail);
  }

  getVersions$(): Observable<DocumentBuildingBlockVersionResponse[]> {
    return this.store.select(selectAdminDocumentBlockVersions);
  }

  getVersionsLoading$(): Observable<boolean> {
    return this.store.select(selectAdminDocumentBlockVersionsLoading);
  }

  getCreating$(): Observable<boolean> {
    return this.store.select(selectAdminDocumentBlocksCreating);
  }

  getSaving$(): Observable<boolean> {
    return this.store.select(selectAdminDocumentBlocksSaving);
  }

  getPublishing$(): Observable<boolean> {
    return this.store.select(selectAdminDocumentBlocksPublishing);
  }

  getArchiving$(): Observable<boolean> {
    return this.store.select(selectAdminDocumentBlocksArchiving);
  }

  getLastCreatedId$(): Observable<string | null> {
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

  /** Reloads the current page with the current search and filter. Live updates do it without a loading indicator. */
  reload(quiet = false): void {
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
            ...(quiet ? { quiet } : {}),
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

  update(id: string, dto: UpdateDocumentBuildingBlockDto, version: string): void {
    this.store.dispatch(updateAdminDocumentBlock({ id, dto, version }));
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
