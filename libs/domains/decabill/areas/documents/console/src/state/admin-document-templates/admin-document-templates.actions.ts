import type {
  CreateDocumentTemplateDto,
  DocumentTemplateListItem,
  DocumentTemplateResponse,
  DocumentTemplateVersionResponse,
  UpdateDocumentTemplateDto,
} from '@decabill/documents-api';
import { createAction, props } from '@ngrx/store';

export const loadAdminDocumentTemplates = createAction(
  '[AdminDocumentTemplates] Load Templates',
  props<{ search?: string; page?: number; pageSize?: number; includeArchived?: boolean; quiet?: boolean }>(),
);
export const loadAdminDocumentTemplatesSuccess = createAction(
  '[AdminDocumentTemplates] Load Templates Success',
  props<{ items: DocumentTemplateListItem[]; total: number }>(),
);
export const loadAdminDocumentTemplatesFailure = createAction(
  '[AdminDocumentTemplates] Load Templates Failure',
  props<{ error: string }>(),
);

export const loadAdminDocumentTemplate = createAction(
  '[AdminDocumentTemplates] Load Template',
  props<{ id: string }>(),
);
export const loadAdminDocumentTemplateSuccess = createAction(
  '[AdminDocumentTemplates] Load Template Success',
  props<{ template: DocumentTemplateResponse }>(),
);
export const loadAdminDocumentTemplateFailure = createAction(
  '[AdminDocumentTemplates] Load Template Failure',
  props<{ error: string }>(),
);

export const createAdminDocumentTemplate = createAction(
  '[AdminDocumentTemplates] Create Template',
  props<{ dto: CreateDocumentTemplateDto }>(),
);
export const createAdminDocumentTemplateSuccess = createAction(
  '[AdminDocumentTemplates] Create Template Success',
  props<{ template: DocumentTemplateResponse }>(),
);
export const createAdminDocumentTemplateFailure = createAction(
  '[AdminDocumentTemplates] Create Template Failure',
  props<{ error: string }>(),
);

export const updateAdminDocumentTemplate = createAction(
  '[AdminDocumentTemplates] Update Template',
  props<{ id: string; dto: UpdateDocumentTemplateDto; version: string }>(),
);
export const updateAdminDocumentTemplateSuccess = createAction(
  '[AdminDocumentTemplates] Update Template Success',
  props<{ template: DocumentTemplateResponse }>(),
);
export const updateAdminDocumentTemplateFailure = createAction(
  '[AdminDocumentTemplates] Update Template Failure',
  props<{ error: string; conflict: DocumentTemplateResponse | null }>(),
);

/** Publishes the draft (admins only); the success carries the new version and the reloaded template. */
export const publishAdminDocumentTemplate = createAction(
  '[AdminDocumentTemplates] Publish Template',
  props<{ id: string }>(),
);
export const publishAdminDocumentTemplateSuccess = createAction(
  '[AdminDocumentTemplates] Publish Template Success',
  props<{ version: DocumentTemplateVersionResponse; template: DocumentTemplateResponse }>(),
);
export const publishAdminDocumentTemplateFailure = createAction(
  '[AdminDocumentTemplates] Publish Template Failure',
  props<{ error: string }>(),
);

export const archiveAdminDocumentTemplate = createAction(
  '[AdminDocumentTemplates] Archive Template',
  props<{ id: string }>(),
);
export const unarchiveAdminDocumentTemplate = createAction(
  '[AdminDocumentTemplates] Unarchive Template',
  props<{ id: string }>(),
);
export const archiveAdminDocumentTemplateSuccess = createAction(
  '[AdminDocumentTemplates] Archive Template Success',
  props<{ template: DocumentTemplateResponse }>(),
);
export const archiveAdminDocumentTemplateFailure = createAction(
  '[AdminDocumentTemplates] Archive Template Failure',
  props<{ error: string }>(),
);

export const loadAdminDocumentTemplateVersions = createAction(
  '[AdminDocumentTemplates] Load Template Versions',
  props<{ id: string }>(),
);
export const loadAdminDocumentTemplateVersionsSuccess = createAction(
  '[AdminDocumentTemplates] Load Template Versions Success',
  props<{ id: string; versions: DocumentTemplateVersionResponse[] }>(),
);
export const loadAdminDocumentTemplateVersionsFailure = createAction(
  '[AdminDocumentTemplates] Load Template Versions Failure',
  props<{ error: string }>(),
);

export const clearAdminDocumentTemplateSelection = createAction('[AdminDocumentTemplates] Clear Template Selection');
