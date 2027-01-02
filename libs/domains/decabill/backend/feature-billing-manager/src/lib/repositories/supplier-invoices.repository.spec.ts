import { runWithTenantId } from '@forepath/shared/backend/util-http-context';
import { type DataSource, SelectQueryBuilder } from 'typeorm';

import { SupplierContractEntity } from '../entities/supplier-contract.entity';
import { SupplierInvoiceEntity } from '../entities/supplier-invoice.entity';
import { createSqlDataSource } from '../search/testing/search-sql.testing';

import { SupplierContractsRepository } from './supplier-contracts.repository';
import { SupplierInvoicesRepository } from './supplier-invoices.repository';

describe('repositories that join the suppliers of another area', () => {
  let dataSource: DataSource;
  let sql: string;

  beforeAll(async () => {
    dataSource = await createSqlDataSource();
  });

  beforeEach(() => {
    jest.spyOn(SelectQueryBuilder.prototype, 'getOne').mockImplementation(async function (
      this: SelectQueryBuilder<SupplierInvoiceEntity>,
    ) {
      sql = this.getQuery();

      return { id: 'x1' } as never;
    });
  });

  afterEach(() => jest.restoreAllMocks());

  it('reads an invoice of the own tenant together with its supplier', async () => {
    const repository = new SupplierInvoicesRepository(dataSource.getRepository(SupplierInvoiceEntity));

    await runWithTenantId('acme', async () => await repository.findByIdOrThrow('x1'));

    expect(sql).toContain('"supplier"."supplier_number" AS "supplier_supplier_number"');
    expect(sql).toContain(
      'LEFT JOIN "billing_supplier_profiles" "supplier" ON "supplier"."id" = "invoice"."supplier_id"',
    );
    expect(sql).toContain('"supplierFilter"."tenant_id" = ');
  });

  it('only finds contracts with suppliers of the own tenant', async () => {
    const repository = new SupplierContractsRepository(dataSource.getRepository(SupplierContractEntity));

    await runWithTenantId('acme', async () => await repository.findByIdOrThrow('x1'));

    expect(sql).toMatch(
      /INNER JOIN "billing_supplier_profiles" "supplier" ON "supplier"\."id" = "contract"\."supplier_id"/,
    );
    expect(sql).toContain('"supplier"."tenant_id" = ');
  });
});
