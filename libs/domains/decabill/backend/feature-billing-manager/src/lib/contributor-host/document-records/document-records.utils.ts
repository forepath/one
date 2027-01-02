import {
  addressLineOf,
  type DocumentLanguage,
  DocumentLinkType,
  type DocumentRecordSource,
  type DocumentValues,
  type DocumentValuesQuery,
  personNameOf,
  toDocumentText,
} from '@decabill/documents-api';
import { outputFormatter } from '@forepath/shared/backend/util-i18n';
import type { DataSource, EntityManager } from 'typeorm';

type Row = Record<string, string | Date | null>;
/** Joins that lead from the record `r` to its tenant, and what is printed of it. */
interface Target {
  from: string;
  label: string;
  customer?: string;
  tenant: string;
}
type Targets = Partial<Record<DocumentLinkType, Target>>;
type FindRow = (sql: string, id: string | null | undefined) => Promise<Row | undefined>;
type Describe = (query: DocumentValuesQuery, findRow: FindRow) => Promise<DocumentValues>;

const OF_USER = 'INNER JOIN users u ON u.id = r.user_id';
const dateIn =
  (language: DocumentLanguage) =>
  (...dates: (string | Date | null | undefined)[]): string | undefined => {
    const date = dates.find(Boolean);

    return date ? outputFormatter(language).date(date) : undefined;
  };
const amountIn = (language: DocumentLanguage, row: Row): string =>
  outputFormatter(language).amount(row['total_gross'] as string, row['currency'] as string);
/** Empty values stay out, so that a document that uses them cannot be sent. */
const valuesOf = (values: Record<string, unknown>): DocumentValues['values'] =>
  Object.fromEntries(Object.entries(values).filter(([, value]) => toDocumentText(value) !== undefined));
const customerOf = (row: Row | undefined): string | null => (row?.['user_id'] as string | undefined) ?? null;
const createSource = (
  dataSource: DataSource,
  targets: Targets,
  describe?: Describe,
): DocumentRecordSource<EntityManager> => ({
  linkTypes: Object.keys(targets) as DocumentLinkType[],
  findTarget: async (linkType, targetId, tenantId, manager) => {
    const target = targets[linkType];

    if (!target) return null;

    const { from, label, customer = 'NULL::uuid', tenant } = target;
    const [row]: Row[] = await (manager ?? dataSource.manager).query(
      `SELECT r.id, ${label} AS label, ${customer} AS customer_user_id FROM ${from} WHERE r.id = $1 AND ${tenant} = $2`,
      [targetId, tenantId],
    );

    return row
      ? { label: row['label'] as string | null, customerUserId: row['customer_user_id'] as string | null }
      : null;
  },
  ...(describe
    ? {
        findValues: (query) =>
          describe(query, async (sql, id) => {
            if (!id) return undefined;

            const [row]: Row[] = await dataSource.manager.query(sql, [id, query.tenantId]);

            return row;
          }),
      }
    : {}),
});

export const offerRecords = (dataSource: DataSource): DocumentRecordSource<EntityManager> =>
  createSource(
    dataSource,
    {
      [DocumentLinkType.OFFER]: {
        from: `billing_offers r ${OF_USER}`,
        label: 'r.offer_number',
        customer: 'r.user_id',
        tenant: 'u.tenant_id',
      },
    },
    async ({ links, language }, findRow) => {
      const offer = await findRow(
        `SELECT r.offer_number, r.archived_at, r.created_at, r.total_gross, r.currency, r.user_id
           FROM billing_offers r ${OF_USER} WHERE r.id = $1 AND u.tenant_id = $2`,
        links[DocumentLinkType.OFFER],
      );

      return {
        customerUserId: customerOf(offer),
        values: valuesOf({
          'offer.number': offer?.['offer_number'],
          'offer.date': dateIn(language)(offer?.['archived_at'], offer?.['created_at']),
          'offer.total': offer && amountIn(language, offer),
        }),
      };
    },
  );

export const subscriptionRecords = (dataSource: DataSource): DocumentRecordSource<EntityManager> =>
  createSource(
    dataSource,
    {
      [DocumentLinkType.SUBSCRIPTION]: {
        from: `billing_subscriptions r ${OF_USER}`,
        label: 'r.number',
        customer: 'r.user_id',
        tenant: 'u.tenant_id',
      },
    },
    async ({ links, language }, findRow) => {
      const subscription = await findRow(
        `SELECT r.number, r.current_period_start, r.created_at, r.user_id, plan.name AS plan_name
           FROM billing_subscriptions r ${OF_USER}
           LEFT JOIN billing_service_plans plan ON plan.id = r.plan_id
          WHERE r.id = $1 AND u.tenant_id = $2`,
        links[DocumentLinkType.SUBSCRIPTION],
      );

      return {
        customerUserId: customerOf(subscription),
        values: valuesOf({
          'subscription.number': subscription?.['number'],
          'subscription.plan': subscription?.['plan_name'],
          'subscription.startDate': dateIn(language)(
            subscription?.['current_period_start'],
            subscription?.['created_at'],
          ),
        }),
      };
    },
  );

export const orderRecords = (dataSource: DataSource): DocumentRecordSource<EntityManager> =>
  createSource(
    dataSource,
    {
      [DocumentLinkType.ARTICLE_ORDER]: {
        from: 'billing_article_orders r',
        label: 'r.order_number',
        customer: 'r.user_id',
        tenant: 'r.tenant_id',
      },
      [DocumentLinkType.SHIPMENT]: {
        from: 'billing_shipments r',
        label: 'r.shipment_number',
        customer: 'r.user_id',
        tenant: 'r.tenant_id',
      },
    },
    async ({ links, language }, findRow) => {
      const order = await findRow(
        `SELECT r.order_number, r.created_at, r.user_id
           FROM billing_article_orders r WHERE r.id = $1 AND r.tenant_id = $2`,
        links[DocumentLinkType.ARTICLE_ORDER],
      );

      return {
        customerUserId: customerOf(order),
        values: valuesOf({
          'order.number': order?.['order_number'],
          'order.date': dateIn(language)(order?.['created_at']),
        }),
      };
    },
  );

export const invoiceRecords = (dataSource: DataSource): DocumentRecordSource<EntityManager> =>
  createSource(
    dataSource,
    {
      [DocumentLinkType.INVOICE]: {
        from: `billing_invoices r ${OF_USER}`,
        label: 'r.invoice_number',
        customer: 'r.user_id',
        tenant: 'u.tenant_id',
      },
    },
    async ({ links, language }, findRow) => {
      const invoice = await findRow(
        `SELECT r.invoice_number, r.issued_at, r.created_at, r.total_gross, r.currency, r.user_id
           FROM billing_invoices r ${OF_USER} WHERE r.id = $1 AND u.tenant_id = $2`,
        links[DocumentLinkType.INVOICE],
      );

      return {
        customerUserId: customerOf(invoice),
        values: valuesOf({
          'invoice.number': invoice?.['invoice_number'],
          'invoice.date': dateIn(language)(invoice?.['issued_at'], invoice?.['created_at']),
          'invoice.total': invoice && amountIn(language, invoice),
        }),
      };
    },
  );

export const projectRecords = (dataSource: DataSource): DocumentRecordSource<EntityManager> =>
  createSource(
    dataSource,
    {
      [DocumentLinkType.PROJECT]: {
        from: `billing_projects r ${OF_USER}`,
        label: 'r.name',
        customer: 'r.user_id',
        tenant: 'u.tenant_id',
      },
      [DocumentLinkType.PROJECT_TICKET]: {
        from: 'billing_project_tickets r INNER JOIN billing_projects p ON p.id = r.project_id INNER JOIN users u ON u.id = p.user_id',
        label: 'r.title',
        customer: 'p.user_id',
        tenant: 'u.tenant_id',
      },
    },
    async ({ links }, findRow) => {
      const ticket = await findRow(
        `SELECT r.project_id FROM billing_project_tickets r INNER JOIN billing_projects p ON p.id = r.project_id
           INNER JOIN users u ON u.id = p.user_id WHERE r.id = $1 AND u.tenant_id = $2`,
        links[DocumentLinkType.PROJECT_TICKET],
      );
      const project = await findRow(
        `SELECT r.name, r.customer_project_reference, r.user_id
           FROM billing_projects r ${OF_USER} WHERE r.id = $1 AND u.tenant_id = $2`,
        links[DocumentLinkType.PROJECT] ?? (ticket?.['project_id'] as string | undefined),
      );

      return {
        customerUserId: customerOf(project),
        values: valuesOf({
          'project.name': project?.['name'],
          // Projects have no number of their own. Documents print the reference of the customer.
          'project.number': project?.['customer_project_reference'],
        }),
      };
    },
  );

export const supplierRecords = (dataSource: DataSource): DocumentRecordSource<EntityManager> =>
  createSource(
    dataSource,
    {
      [DocumentLinkType.SUPPLIER_PROFILE]: {
        from: 'billing_supplier_profiles r',
        label: 'r.supplier_number',
        tenant: 'r.tenant_id',
      },
      [DocumentLinkType.SUPPLIER_CONTRACT]: {
        from: 'billing_supplier_contracts r INNER JOIN billing_supplier_profiles s ON s.id = r.supplier_id',
        label: 'r.contract_number',
        tenant: 's.tenant_id',
      },
    },
    async ({ links }, findRow) => {
      const contract = await findRow(
        `SELECT r.supplier_id FROM billing_supplier_contracts r
           INNER JOIN billing_supplier_profiles s ON s.id = r.supplier_id WHERE r.id = $1 AND s.tenant_id = $2`,
        links[DocumentLinkType.SUPPLIER_CONTRACT],
      );
      const supplier = await findRow(
        `SELECT r.company, r.first_name AS "firstName", r.last_name AS "lastName", r.supplier_number
           FROM billing_supplier_profiles r WHERE r.id = $1 AND r.tenant_id = $2`,
        links[DocumentLinkType.SUPPLIER_PROFILE] ?? (contract?.['supplier_id'] as string | undefined),
      );

      return {
        values: valuesOf({
          'supplier.name': supplier && (toDocumentText(supplier['company']) ?? personNameOf(supplier)),
          'supplier.number': supplier?.['supplier_number'],
        }),
      };
    },
  );

export const vehicleRecords = (dataSource: DataSource): DocumentRecordSource<EntityManager> =>
  createSource(
    dataSource,
    { [DocumentLinkType.VEHICLE]: { from: 'billing_vehicles r', label: 'r.license_plate', tenant: 'r.tenant_id' } },
    async ({ links }, findRow) => {
      const vehicle = await findRow(
        'SELECT r.license_plate FROM billing_vehicles r WHERE r.id = $1 AND r.tenant_id = $2',
        links[DocumentLinkType.VEHICLE],
      );

      return { values: valuesOf({ 'vehicle.licensePlate': vehicle?.['license_plate'] }) };
    },
  );

export const inventoryRecords = (dataSource: DataSource): DocumentRecordSource<EntityManager> =>
  createSource(dataSource, {
    [DocumentLinkType.INVENTORY_LENDING]: {
      from: 'billing_inventory_lendings r',
      label: 'r.document_number',
      customer: "CASE WHEN r.borrower_kind = 'customer' THEN r.borrower_user_id ELSE NULL END",
      tenant: 'r.tenant_id',
    },
  });

export const customerReferenceRecords = (dataSource: DataSource): DocumentRecordSource<EntityManager> =>
  createSource(
    dataSource,
    {
      [DocumentLinkType.CUSTOMER_REFERENCE]: {
        from: 'billing_customer_references r',
        label: 'r.value',
        customer: 'r.user_id',
        tenant: 'r.tenant_id',
      },
    },
    async ({ links }, findRow) => {
      const reference = await findRow(
        'SELECT r.value, r.user_id FROM billing_customer_references r WHERE r.id = $1 AND r.tenant_id = $2',
        links[DocumentLinkType.CUSTOMER_REFERENCE],
      );

      return { customerUserId: customerOf(reference), values: valuesOf({ 'reference.value': reference?.['value'] }) };
    },
  );

export const employeeRecords = (dataSource: DataSource): DocumentRecordSource<EntityManager> =>
  createSource(
    dataSource,
    {
      [DocumentLinkType.EMPLOYEE_PROFILE]: {
        from: 'billing_employee_profiles r',
        label: 'r.employee_number',
        tenant: 'r.tenant_id',
      },
    },
    async ({ links, employeeUserId }, findRow) => {
      const sql = `SELECT r.first_name AS "firstName", r.last_name AS "lastName", r.employee_number
                     FROM billing_employee_profiles r`;
      const employee =
        (await findRow(`${sql} WHERE r.id = $1 AND r.tenant_id = $2`, links[DocumentLinkType.EMPLOYEE_PROFILE])) ??
        (await findRow(`${sql} WHERE r.user_id = $1 AND r.tenant_id = $2`, employeeUserId));

      return {
        values: valuesOf({
          'employee.name': employee && personNameOf(employee),
          'employee.number': employee?.['employee_number'],
        }),
      };
    },
  );

export const customerRecords = (dataSource: DataSource): DocumentRecordSource<EntityManager> =>
  createSource(
    dataSource,
    {
      [DocumentLinkType.CUSTOMER_PROFILE]: {
        from: `billing_customer_profiles r ${OF_USER}`,
        label: 'r.customer_number',
        customer: 'r.user_id',
        tenant: 'u.tenant_id',
      },
    },
    async ({ links, language, customerUserId }, findRow) => {
      const sql = `SELECT r.first_name AS "firstName", r.last_name AS "lastName", r.company, r.customer_number, r.email,
          r.vat_id, r.address_line_1 AS "addressLine1", r.address_line_2 AS "addressLine2",
          r.postal_code AS "postalCode", r.city, r.country, u.email AS user_email
        FROM billing_customer_profiles r ${OF_USER}`;
      const customer =
        (await findRow(`${sql} WHERE r.id = $1 AND u.tenant_id = $2`, links[DocumentLinkType.CUSTOMER_PROFILE])) ??
        (await findRow(`${sql} WHERE r.user_id = $1 AND u.tenant_id = $2`, customerUserId));

      return {
        values: valuesOf(
          customer
            ? {
                'customer.name': personNameOf(customer) ?? customer['company'],
                'customer.company': customer['company'],
                'customer.number': customer['customer_number'],
                'customer.address': addressLineOf(customer, (code) => outputFormatter(language).country(code)),
                'customer.email': toDocumentText(customer['email']) ?? customer['user_email'],
                'customer.vatId': customer['vat_id'],
              }
            : {},
        ),
      };
    },
  );
