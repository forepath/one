import type { SearchIndexSource } from '@forepath/search-index-api';
import type { DataSource } from 'typeorm';

import { InvoiceEntity } from '../../entities/invoice.entity';
import { listWithUserEmail, ofCustomersInTenant } from '../utils/search-rows.utils';

import { mapInvoiceToSearchDocument } from './invoices-search-document.utils';
import { INVOICES_SEARCH } from './invoices-search.constants';

export const invoiceIndexSources = (dataSource: DataSource): SearchIndexSource[] => [
  {
    kind: INVOICES_SEARCH,
    listDocuments: async (page) => {
      const qb = dataSource.getRepository(InvoiceEntity).createQueryBuilder('inv');
      const rows = await listWithUserEmail(
        ofCustomersInTenant(qb, 'inv.user_id', page).leftJoinAndSelect('inv.subscription', 'subscription'),
      );

      return rows.map(({ row, userEmail }) =>
        mapInvoiceToSearchDocument(row, page.tenantId, { userEmail, subscriptionNumber: row.subscription?.number }),
      );
    },
  },
];
