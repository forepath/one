import { Injectable, inject } from '@angular/core';
import type {
  CreateDocumentTemplateDto,
  DocumentTemplateListItem,
  DocumentTemplateResponse,
  DocumentTemplateVersionResponse,
  UpdateDocumentTemplateDto,
} from '@decabill/documents-api';
import { Store } from '@ngrx/store';
import { type Observable, take } from 'rxjs';

import {
  archiveAdminDocumentTemplate,
  clearAdminDocumentTemplateSelection,
  createAdminDocumentTemplate,
  loadAdminDocumentTemplate,
  loadAdminDocumentTemplates,
  loadAdminDocumentTemplateVersions,
  publishAdminDocumentTemplate,
  unarchiveAdminDocumentTemplate,
  updateAdminDocumentTemplate,
} from './admin-document-templates.actions';
import {
  selectAdminDocumentTemplateLastCreatedId,
  selectAdminDocumentTemplateLoadingDetail,
  selectAdminDocumentTemplates,
  selectAdminDocumentTemplatesArchiving,
  selectAdminDocumentTemplatesCreating,
  selectAdminDocumentTemplatesError,
  selectAdminDocumentTemplatesMutationError,
  selectAdminDocumentTemplatesIsConflict,
  selectAdminDocumentTemplatesIncludeArchived,
  selectAdminDocumentTemplatesLoading,
  selectAdminDocumentTemplatesPublishing,
  selectAdminDocumentTemplatesSaving,
  selectAdminDocumentTemplatesState,
  selectAdminDocumentTemplatesTotal,
  selectAdminDocumentTemplateVersions,
  selectAdminDocumentTemplateVersionsLoading,
  selectSelectedAdminDocumentTemplate,
} from './admin-document-templates.selectors';

@Injectable()
export class AdminDocumentTemplatesFacade {
  private readonly store = inject(Store);

  getItems$(): Observable<DocumentTemplateListItem[]> {
    return this.store.select(selectAdminDocumentTemplates);
  }

  getTotal$(): Observable<number> {
    return this.store.select(selectAdminDocumentTemplatesTotal);
  }

  getIncludeArchived$(): Observable<boolean> {
    return this.store.select(selectAdminDocumentTemplatesIncludeArchived);
  }

  getLoading$(): Observable<boolean> {
    return this.store.select(selectAdminDocumentTemplatesLoading);
  }

  getError$(): Observable<string | null> {
    return this.store.select(selectAdminDocumentTemplatesError);
  }

  /** Failure of the last create / save / publish / action (`getError$` covers loads only). */
  getMutationError$(): Observable<string | null> {
    return this.store.select(selectAdminDocumentTemplatesMutationError);
  }

  /** Whether somebody else was faster than the last save. */
  getIsConflict$(): Observable<boolean> {
    return this.store.select(selectAdminDocumentTemplatesIsConflict);
  }

  getSelected$(): Observable<DocumentTemplateResponse | null> {
    return this.store.select(selectSelectedAdminDocumentTemplate);
  }

  getLoadingDetail$(): Observable<boolean> {
    return this.store.select(selectAdminDocumentTemplateLoadingDetail);
  }

  getVersions$(): Observable<DocumentTemplateVersionResponse[]> {
    return this.store.select(selectAdminDocumentTemplateVersions);
  }

  getVersionsLoading$(): Observable<boolean> {
    return this.store.select(selectAdminDocumentTemplateVersionsLoading);
  }

  getCreating$(): Observable<boolean> {
    return this.store.select(selectAdminDocumentTemplatesCreating);
  }

  getSaving$(): Observable<boolean> {
    return this.store.select(selectAdminDocumentTemplatesSaving);
  }

  getPublishing$(): Observable<boolean> {
    return this.store.select(selectAdminDocumentTemplatesPublishing);
  }

  getArchiving$(): Observable<boolean> {
    return this.store.select(selectAdminDocumentTemplatesArchiving);
  }

  getLastCreatedId$(): Observable<string | null> {
    return this.store.select(selectAdminDocumentTemplateLastCreatedId);
  }

  /** Loads one page (replace-page) of the filtered list. */
  loadList(params?: { search?: string; page?: number; pageSize?: number; includeArchived?: boolean }): void {
    this.store.dispatch(
      loadAdminDocumentTemplates({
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
      .select(selectAdminDocumentTemplatesState)
      .pipe(take(1))
      .subscribe((state) =>
        this.store.dispatch(
          loadAdminDocumentTemplates({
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
    this.store.dispatch(loadAdminDocumentTemplate({ id }));
  }

  create(dto: CreateDocumentTemplateDto): void {
    this.store.dispatch(createAdminDocumentTemplate({ dto }));
  }

  update(id: string, dto: UpdateDocumentTemplateDto, version: string): void {
    this.store.dispatch(updateAdminDocumentTemplate({ id, dto, version }));
  }

  publish(id: string): void {
    this.store.dispatch(publishAdminDocumentTemplate({ id }));
  }

  archive(id: string): void {
    this.store.dispatch(archiveAdminDocumentTemplate({ id }));
  }

  unarchive(id: string): void {
    this.store.dispatch(unarchiveAdminDocumentTemplate({ id }));
  }

  loadVersions(id: string): void {
    this.store.dispatch(loadAdminDocumentTemplateVersions({ id }));
  }

  clearSelection(): void {
    this.store.dispatch(clearAdminDocumentTemplateSelection());
  }
}
