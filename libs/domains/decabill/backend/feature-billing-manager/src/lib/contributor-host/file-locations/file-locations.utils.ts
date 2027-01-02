import type { FileLocation } from '@decabill/files-api';
import { FileStorageScope } from '@forepath/shared/backend/util-file-storage';
import type { DataSource } from 'typeorm';

import { DatevExportScope, DatevExportStatus } from '../../constants/datev-export.constants';

/** Files of one kind, straight from the tables of the area that stores them. */
type ListFiles = (database: Pick<DataSource, 'query'>, tenantId: string) => Promise<FileLocation[]>;

interface StorageRow {
  storage_key: string;
  updated_at: Date;
}

const toLocations = (rows: readonly StorageRow[], tenantId: string, scope: FileStorageScope): FileLocation[] =>
  rows.map((row) => ({ tenantId, scope, storageKey: row.storage_key, updatedAt: row.updated_at }));

/** Invoices with their effort reports, then cancellations and credit notes. */
export const listInvoiceFiles: ListFiles = async (database, tenantId) => {
  const invoices: {
    pdf_storage_key: string | null;
    effort_report_storage_key: string | null;
    created_at: Date;
  }[] = await database.query(
    `
      SELECT i.pdf_storage_key, i.effort_report_storage_key, i.created_at
      FROM billing_invoices i
      INNER JOIN users u ON u.id = i.user_id
      WHERE u.tenant_id = $1
        AND (i.pdf_storage_key IS NOT NULL OR i.effort_report_storage_key IS NOT NULL)
      `,
    [tenantId],
  );
  const files = invoices.flatMap(
    ({ pdf_storage_key: pdf, effort_report_storage_key: report, created_at: updatedAt }) => [
      ...(pdf ? [{ tenantId, scope: FileStorageScope.customerInvoices, storageKey: pdf, updatedAt }] : []),
      ...(report ? [{ tenantId, scope: FileStorageScope.customerEffortReports, storageKey: report, updatedAt }] : []),
    ],
  );

  for (const table of ['billing_invoice_void_documents', 'billing_invoice_credit_documents']) {
    const rows: StorageRow[] = await database.query(
      `
      SELECT d.pdf_storage_key AS storage_key, d.created_at AS updated_at
      FROM ${table} d
      INNER JOIN billing_invoices i ON i.id = d.invoice_id
      INNER JOIN users u ON u.id = i.user_id
      WHERE u.tenant_id = $1
      `,
      [tenantId],
    );

    files.push(...(toLocations(rows, tenantId, FileStorageScope.customerInvoices) as typeof files));
  }

  return files;
};

/** Offers and, for accepted ones, the order confirmation stored next to them. */
export const listOfferFiles: ListFiles = async (database, tenantId) => {
  const rows: {
    pdf_storage_key: string | null;
    confirmation_pdf_storage_key: string | null;
    updated_at: Date;
  }[] = await database.query(
    `
      SELECT o.pdf_storage_key, o.confirmation_pdf_storage_key, o.updated_at
      FROM billing_offers o
      INNER JOIN users u ON u.id = o.user_id
      WHERE u.tenant_id = $1
        AND (o.pdf_storage_key IS NOT NULL OR o.confirmation_pdf_storage_key IS NOT NULL)
      `,
    [tenantId],
  );

  return rows.flatMap((row) =>
    [row.pdf_storage_key, row.confirmation_pdf_storage_key]
      .filter((storageKey): storageKey is string => Boolean(storageKey))
      .map((storageKey) => ({
        tenantId,
        scope: FileStorageScope.customerOffers,
        storageKey,
        updatedAt: row.updated_at,
      })),
  );
};

export const listSupplierInvoiceFiles: ListFiles = async (database, tenantId) =>
  toLocations(
    await database.query(
      `
      SELECT si.document_storage_key AS storage_key, si.created_at AS updated_at
      FROM billing_supplier_invoices si
      INNER JOIN billing_supplier_profiles sp ON sp.id = si.supplier_id
      WHERE sp.tenant_id = $1
        AND si.document_storage_key IS NOT NULL
      `,
      [tenantId],
    ),
    tenantId,
    FileStorageScope.supplierInvoices,
  );

export const listDatevFiles: ListFiles = async (database, tenantId) =>
  toLocations(
    await database.query(
      `
      SELECT storage_key, COALESCE(completed_at, created_at) AS updated_at
      FROM billing_datev_exports
      WHERE scope = $1
        AND tenant_id = $2
        AND status = $3
        AND storage_key IS NOT NULL
      `,
      [DatevExportScope.TENANT, tenantId, DatevExportStatus.COMPLETED],
    ),
    tenantId,
    FileStorageScope.datevExports,
  );

/** Exports that contain all tenants. */
export async function listUnifiedDatevFiles(database: Pick<DataSource, 'query'>): Promise<FileLocation[]> {
  const rows: (StorageRow & { tenant_id: string })[] = await database.query(
    `
      SELECT storage_key, COALESCE(completed_at, created_at) AS updated_at, tenant_id
      FROM billing_datev_exports
      WHERE scope = $1
        AND status = $2
        AND storage_key IS NOT NULL
      `,
    [DatevExportScope.UNIFIED, DatevExportStatus.COMPLETED],
  );

  return rows.flatMap((row) => toLocations([row], row.tenant_id, FileStorageScope.datevExports));
}

export const listTicketAttachments: ListFiles = async (database, tenantId) =>
  toLocations(
    await database.query(
      `
      SELECT a.storage_key, a.created_at AS updated_at
      FROM billing_project_ticket_attachments a
      INNER JOIN billing_project_tickets t ON t.id = a.ticket_id
      INNER JOIN billing_projects p ON p.id = t.project_id
      INNER JOIN users u ON u.id = p.user_id
      WHERE u.tenant_id = $1
      `,
      [tenantId],
    ),
    tenantId,
    FileStorageScope.projectTicketAttachments,
  );

export const listInventoryDocuments: ListFiles = async (database, tenantId) =>
  toLocations(
    await database.query(
      `
      SELECT m.pdf_storage_key AS storage_key, m.created_at AS updated_at
      FROM billing_inventory_movements m
      WHERE m.tenant_id = $1
        AND m.pdf_storage_key IS NOT NULL
      `,
      [tenantId],
    ),
    tenantId,
    FileStorageScope.inventoryDocuments,
  );

/** Uploaded statements of banks and payment providers. */
export const listBankImportFiles: ListFiles = async (database, tenantId) =>
  toLocations(
    await database.query(
      `
      SELECT b.storage_key, b.created_at AS updated_at
      FROM billing_accounting_bank_imports b
      WHERE b.tenant_id = $1 AND b.storage_key IS NOT NULL
      `,
      [tenantId],
    ),
    tenantId,
    FileStorageScope.accountingImports,
  );
