import type {
  CreateDocumentBuildingBlockDto,
  DocumentBuildingBlockListItem,
  DocumentBuildingBlockResponse,
  DocumentBuildingBlockVersionResponse,
  UpdateDocumentBuildingBlockDto,
} from '@decabill/documents-api';
import { createAction, props } from '@ngrx/store';

export const loadAdminDocumentBlocks = createAction(
  '[AdminDocumentBlocks] Load Building Blocks',
  props<{ search?: string; page?: number; pageSize?: number; includeArchived?: boolean; quiet?: boolean }>(),
);
export const loadAdminDocumentBlocksSuccess = createAction(
  '[AdminDocumentBlocks] Load Building Blocks Success',
  props<{ items: DocumentBuildingBlockListItem[]; total: number }>(),
);
export const loadAdminDocumentBlocksFailure = createAction(
  '[AdminDocumentBlocks] Load Building Blocks Failure',
  props<{ error: string }>(),
);

export const loadAdminDocumentBlock = createAction(
  '[AdminDocumentBlocks] Load Building Block',
  props<{ id: string }>(),
);
export const loadAdminDocumentBlockSuccess = createAction(
  '[AdminDocumentBlocks] Load Building Block Success',
  props<{ block: DocumentBuildingBlockResponse }>(),
);
export const loadAdminDocumentBlockFailure = createAction(
  '[AdminDocumentBlocks] Load Building Block Failure',
  props<{ error: string }>(),
);

export const createAdminDocumentBlock = createAction(
  '[AdminDocumentBlocks] Create Building Block',
  props<{ dto: CreateDocumentBuildingBlockDto }>(),
);
export const createAdminDocumentBlockSuccess = createAction(
  '[AdminDocumentBlocks] Create Building Block Success',
  props<{ block: DocumentBuildingBlockResponse }>(),
);
export const createAdminDocumentBlockFailure = createAction(
  '[AdminDocumentBlocks] Create Building Block Failure',
  props<{ error: string }>(),
);

export const updateAdminDocumentBlock = createAction(
  '[AdminDocumentBlocks] Update Building Block',
  props<{ id: string; dto: UpdateDocumentBuildingBlockDto; version: string }>(),
);
export const updateAdminDocumentBlockSuccess = createAction(
  '[AdminDocumentBlocks] Update Building Block Success',
  props<{ block: DocumentBuildingBlockResponse }>(),
);
export const updateAdminDocumentBlockFailure = createAction(
  '[AdminDocumentBlocks] Update Building Block Failure',
  props<{ error: string; conflict: DocumentBuildingBlockResponse | null }>(),
);

/** Publishes the draft (admins only); the success carries the new version and the reloaded building block. */
export const publishAdminDocumentBlock = createAction(
  '[AdminDocumentBlocks] Publish Building Block',
  props<{ id: string }>(),
);
export const publishAdminDocumentBlockSuccess = createAction(
  '[AdminDocumentBlocks] Publish Building Block Success',
  props<{ version: DocumentBuildingBlockVersionResponse; block: DocumentBuildingBlockResponse }>(),
);
export const publishAdminDocumentBlockFailure = createAction(
  '[AdminDocumentBlocks] Publish Building Block Failure',
  props<{ error: string }>(),
);

export const archiveAdminDocumentBlock = createAction(
  '[AdminDocumentBlocks] Archive Building Block',
  props<{ id: string }>(),
);
export const unarchiveAdminDocumentBlock = createAction(
  '[AdminDocumentBlocks] Unarchive Building Block',
  props<{ id: string }>(),
);
export const archiveAdminDocumentBlockSuccess = createAction(
  '[AdminDocumentBlocks] Archive Building Block Success',
  props<{ block: DocumentBuildingBlockResponse }>(),
);
export const archiveAdminDocumentBlockFailure = createAction(
  '[AdminDocumentBlocks] Archive Building Block Failure',
  props<{ error: string }>(),
);

export const loadAdminDocumentBlockVersions = createAction(
  '[AdminDocumentBlocks] Load Building Block Versions',
  props<{ id: string }>(),
);
export const loadAdminDocumentBlockVersionsSuccess = createAction(
  '[AdminDocumentBlocks] Load Building Block Versions Success',
  props<{ id: string; versions: DocumentBuildingBlockVersionResponse[] }>(),
);
export const loadAdminDocumentBlockVersionsFailure = createAction(
  '[AdminDocumentBlocks] Load Building Block Versions Failure',
  props<{ error: string }>(),
);

export const clearAdminDocumentBlockSelection = createAction('[AdminDocumentBlocks] Clear Building Block Selection');
