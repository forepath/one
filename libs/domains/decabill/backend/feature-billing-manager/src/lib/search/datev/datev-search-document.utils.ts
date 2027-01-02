import { type TenantSearchDocument, toSearchDocument } from '@decabill/search-api';

import type { DatevExportEntity } from '../../entities/datev-export.entity';

export function mapDatevExportToSearchDocument(exportRow: DatevExportEntity): TenantSearchDocument {
  return toSearchDocument('datev-exports', exportRow, {
    fileName: exportRow.fileName,
    status: exportRow.status,
    scope: exportRow.scope,
    periodYear: exportRow.periodYear,
    periodMonth: exportRow.periodMonth,
  });
}
