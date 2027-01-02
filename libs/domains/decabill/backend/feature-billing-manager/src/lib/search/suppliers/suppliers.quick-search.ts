import {
  companyOrPerson,
  from,
  type HostQuickSearchSource,
  ofTenant,
} from '@forepath/decabill/backend/util-contributor-host';
import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';

import { SupplierInvoiceEntity } from '../../entities/supplier-invoice.entity';
import { SupplierProfileEntity } from '../../entities/supplier-profile.entity';

export const supplierQuickSearchSources = (): HostQuickSearchSource[] => [
  {
    type: 'supplier-profiles',
    area: 'admin',
    scopes: ['supplier_profile:admin'],
    scoped: ofTenant(SupplierProfileEntity, 'profile'),
    select: {
      id: 'profile.id',
      title: `COALESCE(${companyOrPerson('profile')}, profile.supplier_number)`,
      subtitle: 'profile.supplier_number',
      number: 'profile.supplier_number',
    },
    columns: ['profile.supplier_number', 'profile.company', 'profile.first_name', 'profile.last_name', 'profile.email'],
    orderBy: 'profile.updated_at',
  },
  {
    type: 'supplier-invoices',
    area: 'admin',
    scopes: ['supplier_invoices:admin'],
    scoped: (context) =>
      from(context, SupplierInvoiceEntity, 'invoice')
        .innerJoin(SupplierProfileEntity, 'supplier', 'supplier.id = invoice.supplier_id')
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
