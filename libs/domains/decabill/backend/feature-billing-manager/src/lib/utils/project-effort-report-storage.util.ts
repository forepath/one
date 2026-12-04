import * as path from 'path';

import type { InvoiceEntity } from '../entities/invoice.entity';

export function buildProjectEffortReportStorageKey(
  invoice: Pick<InvoiceEntity, 'id' | 'subscriptionId' | 'userId'>,
): string {
  // Reports archived before 2026-12 keep their `-time-report.pdf` keys (the keys are part of the signatures).
  const fileName = `${invoice.id}-effort-report.pdf`;
  const folder = invoice.subscriptionId?.trim() || path.join('manual', invoice.userId);

  return path.join(folder, fileName);
}
