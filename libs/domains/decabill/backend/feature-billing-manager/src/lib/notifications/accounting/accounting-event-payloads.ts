import type { DatevExportEntity } from '../../entities/datev-export.entity';
import { toIsoString } from '../utils/event-values.utils';

export function toDatevExportPayload(exportRecord: DatevExportEntity): Record<string, unknown> {
  return {
    id: exportRecord.id,
    scope: exportRecord.scope,
    tenantId: exportRecord.tenantId,
    periodYear: exportRecord.periodYear,
    periodMonth: exportRecord.periodMonth,
    status: exportRecord.status,
    fileName: exportRecord.fileName ?? null,
    bookingCount: exportRecord.bookingCount,
    invoiceCount: exportRecord.invoiceCount,
    debtorCount: exportRecord.debtorCount,
    includedTenantIds: exportRecord.includedTenantIds ?? null,
    triggeredBy: exportRecord.triggeredBy ?? null,
    errorMessage: exportRecord.errorMessage ?? null,
    startedAt: toIsoString(exportRecord.startedAt),
    completedAt: toIsoString(exportRecord.completedAt),
    createdAt: toIsoString(exportRecord.createdAt),
    updatedAt: toIsoString(exportRecord.updatedAt),
  };
}
