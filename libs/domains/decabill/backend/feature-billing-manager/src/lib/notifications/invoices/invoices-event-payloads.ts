import type { InvoiceEntity } from '../../entities/invoice.entity';
import { toCustomerReferencesPayload } from '../../utils/customer-reference.utils';

export function toInvoicePayload(invoice: InvoiceEntity): Record<string, unknown> {
  return {
    id: invoice.id,
    subscriptionId: invoice.subscriptionId ?? null,
    projectId: invoice.projectId ?? null,
    offerId: invoice.offerId ?? null,
    userId: invoice.userId,
    invoiceNumber: invoice.invoiceNumber ?? null,
    status: invoice.status,
    currency: invoice.currency,
    totalGross: Number(invoice.totalGross),
    balanceDue: Number(invoice.balanceDue),
    issuedAt: invoice.issuedAt?.toISOString() ?? null,
    voidedAt: invoice.voidedAt?.toISOString() ?? null,
    paidAt: invoice.paidAt?.toISOString() ?? null,
    // The customer's references (purchase order number, ...): business identifiers integrations match invoices on.
    customerReferences: toCustomerReferencesPayload(invoice),
    createdAt: invoice.createdAt.toISOString(),
  };
}
