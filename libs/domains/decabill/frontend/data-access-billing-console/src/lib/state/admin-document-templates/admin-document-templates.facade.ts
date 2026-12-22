import { Injectable, inject } from '@angular/core';
import { Store } from '@ngrx/store';
import { take } from 'rxjs';

import type { CreateDocumentTemplateDto, UpdateDocumentTemplateDto } from '../../types/documents.types';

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

  getItems$() {
    return this.store.select(selectAdminDocumentTemplates);
  }

  getTotal$() {
    return this.store.select(selectAdminDocumentTemplatesTotal);
  }

  getIncludeArchived$() {
    return this.store.select(selectAdminDocumentTemplatesIncludeArchived);
  }

  getLoading$() {
    return this.store.select(selectAdminDocumentTemplatesLoading);
  }

  getError$() {
    return this.store.select(selectAdminDocumentTemplatesError);
  }

  /** Failure of the last create / save / publish / action (`getError$` covers loads only). */
  getMutationError$() {
    return this.store.select(selectAdminDocumentTemplatesMutationError);
  }

  getSelected$() {
    return this.store.select(selectSelectedAdminDocumentTemplate);
  }

  getLoadingDetail$() {
    return this.store.select(selectAdminDocumentTemplateLoadingDetail);
  }

  getVersions$() {
    return this.store.select(selectAdminDocumentTemplateVersions);
  }

  getVersionsLoading$() {
    return this.store.select(selectAdminDocumentTemplateVersionsLoading);
  }

  getCreating$() {
    return this.store.select(selectAdminDocumentTemplatesCreating);
  }

  getSaving$() {
    return this.store.select(selectAdminDocumentTemplatesSaving);
  }

  getPublishing$() {
    return this.store.select(selectAdminDocumentTemplatesPublishing);
  }

  getArchiving$() {
    return this.store.select(selectAdminDocumentTemplatesArchiving);
  }

  getLastCreatedId$() {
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

  /** Reloads the current page with the current search and filter. */
  reload(): void {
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

  update(id: string, dto: UpdateDocumentTemplateDto): void {
    this.store.dispatch(updateAdminDocumentTemplate({ id, dto }));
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
