import { HttpParams } from '@angular/common/http';
import type { DocumentAuthoringListParams } from '@decabill/documents-api';

/** List query of the document authoring lists (templates, building blocks). */
export function documentAuthoringListParams(params?: DocumentAuthoringListParams): HttpParams {
  let httpParams = new HttpParams();

  if (params?.limit != null) httpParams = httpParams.set('limit', String(params.limit));

  if (params?.offset != null) httpParams = httpParams.set('offset', String(params.offset));

  if (params?.search?.trim()) httpParams = httpParams.set('search', params.search.trim());

  if (params?.includeArchived) httpParams = httpParams.set('includeArchived', 'true');

  return httpParams;
}
