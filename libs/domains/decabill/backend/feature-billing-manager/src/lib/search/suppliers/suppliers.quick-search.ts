import { companyOrPerson, from, type HostQuickSearchSource } from '@forepath/decabill/backend/util-contributor-host';
import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';

import { SupplierInvoiceEntity } from '../../entities/supplier-invoice.entity';

export const supplierQuickSearchSources = (): HostQuickSearchSource[] => [
  {
    type: 'supplier-invoices',
    area: 'admin',
    scopes: ['supplier_invoices:admin'],
    scoped: (context) =>
      from(context, SupplierInvoiceEntity, 'invoice')
        .innerJoin('billing_supplier_profiles', 'supplier', 'supplier.id = invoice.supplier_id')
        .where('supplier.tenant_id = :tenantId', { tenantId: getRequiredTenantId() }),
    select: {
      id: 'invoice.id',
      title: 'invoice.invoice_number',
      subtitle: companyOrPerson('supplier'),
      number: 'invoice.invoice_number',
    },
    related: { scope: 'supplier_profile:admin', fields: ['subtitle'] },
    columns: ['invoice.invoice_number', 'invoice.our_order_reference', 'invoice.buyer_reference'],
    orderBy: 'invoice.created_at',
  },
];
