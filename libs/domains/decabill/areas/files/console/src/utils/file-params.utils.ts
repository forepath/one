import { HttpParams } from '@angular/common/http';
import type { AdminFileManagerListParams } from '@decabill/files-api';

export function createFileParams({ path, view, viewTenantId }: AdminFileManagerListParams): HttpParams {
  let params = new HttpParams();

  if (path != null) params = params.set('path', path);

  if (view) params = params.set('view', view);

  if (viewTenantId?.trim()) params = params.set('viewTenantId', viewTenantId.trim());

  return params;
}
