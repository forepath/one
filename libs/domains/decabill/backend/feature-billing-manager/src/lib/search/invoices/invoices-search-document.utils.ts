import { type TenantSearchDocument, toSearchDocument } from '@decabill/search-api';

import type { InvoiceEntity } from '../../entities/invoice.entity';

export function mapInvoiceToSearchDocument(
  invoice: InvoiceEntity,
  tenantId: string,
  extras?: { subscriptionNumber?: string | null; userEmail?: string | null },
): TenantSearchDocument {
  return toSearchDocument(
    'invoices',
    { id: invoice.id, tenantId },
    {
      invoiceNumber: invoice.invoiceNumber,
      customerOrderReference: invoice.customerOrderReference,
      status: invoice.status,
      userId: invoice.userId,
      subscriptionId: invoice.subscriptionId,
      projectId: invoice.projectId,
      offerId: invoice.offerId,
      subscriptionNumber: extras?.subscriptionNumber,
      userEmail: extras?.userEmail,
    },
  );
}
