import {
  type ReferenceDocumentAccess,
  ReferenceDocumentOwner,
  type ReferenceDocumentOwnersApi,
  type ReferenceDocumentOwnerSource,
} from '@decabill/documents-api';
import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

/** Supplier invoices as owners of files, until they are an area. */
@Injectable()
export class ReferenceOwnerSourcesService implements ReferenceDocumentOwnersApi {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  listOwnerSources(): readonly ReferenceDocumentOwnerSource[] {
    return [
      {
        ownerType: ReferenceDocumentOwner.SUPPLIER_INVOICE,
        getOwner: async (id, access) => {
          await this.assertSupplierInvoice(id, access);

          return { userId: null };
        },
        isLocked: async (id) => {
          const [invoice]: { status: string }[] = await this.dataSource.query(
            'SELECT status FROM billing_supplier_invoices WHERE id = $1',
            [id],
          );

          return invoice?.status !== 'draft';
        },
      },
    ];
  }

  private async assertSupplierInvoice(id: string, { isAdmin }: ReferenceDocumentAccess): Promise<void> {
    if (!isAdmin) throw new NotFoundException('Record not found');

    const invoices: unknown[] = await this.dataSource.query(
      `SELECT si.id FROM billing_supplier_invoices si
         INNER JOIN billing_supplier_profiles supplier ON supplier.id = si.supplier_id
        WHERE si.id = $1 AND supplier.tenant_id = $2`,
      [id, getRequiredTenantId()],
    );

    if (!invoices.length) throw new NotFoundException('Supplier invoice not found');
  }
}
