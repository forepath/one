import {
  getTenantIdOrDefault,
  normalizeOutputLanguage,
  outputFormatter,
  type OutputLanguage,
} from '@forepath/shared/backend';
import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';

import { BillingIssuerConfigService } from '../../services/billing-issuer-config.service';
import { BillingOutputLanguageService } from '../../services/billing-output-language.service';
import { DocumentLinkType, DocumentPartyKind, DocumentPartyStatus } from '../constants/document.constants';
import type { DocumentLinkEntity } from '../entities/document-link.entity';
import type { DocumentPartyEntity } from '../entities/document-party.entity';
import type { DocumentEntity } from '../entities/document.entity';
import { DocumentLinksRepository } from '../repositories/document-links.repository';
import { DocumentPartiesRepository } from '../repositories/document-parties.repository';
import type { DocumentVariable } from '../utils/document-tokens.util';

type Row = Record<string, unknown>;
type Values = Partial<Record<DocumentVariable, string>>;

/** Optional preloaded data (avoids reloading inside one request). */
export interface DocumentVariableContext {
  parties?: DocumentPartyEntity[];
  links?: DocumentLinkEntity[];
  /** Document date (default: sent date, else today). */
  date?: Date;
}

function text(value: unknown): string | undefined {
  if (value === null || value === undefined) return undefined;

  const result = String(value).trim();

  return result.length ? result : undefined;
}

function personName(row: Row | undefined): string | undefined {
  return text([row?.['first_name'], row?.['last_name']].filter((part) => text(part)).join(' '));
}

/**
 * Resolves the values of the variables a document may use (`{{customer.company}}`, ...) from its links, parties and
 * the issuer, formatted in the document language. Each source is read from its owning table within the current
 * tenant. Variables without a source are missing from the result (sending is blocked while a used one is missing).
 */
@Injectable()
export class DocumentVariablesService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly issuerConfig: BillingIssuerConfigService,
    private readonly outputLanguage: BillingOutputLanguageService,
    private readonly parties: DocumentPartiesRepository,
    private readonly links: DocumentLinksRepository,
  ) {}

  async resolve(document: DocumentEntity, context: DocumentVariableContext = {}): Promise<Record<string, string>> {
    const language: OutputLanguage =
      normalizeOutputLanguage(document.language) ?? this.outputLanguage.defaultLanguage();
    const format = outputFormatter(language);
    const parties = (context.parties ?? (await this.parties.listForDocument(document.id))).filter(
      (party) => party.status !== DocumentPartyStatus.REPLACED,
    );
    const links = context.links ?? (await this.links.listForDocument(document.id));
    const linked = (type: DocumentLinkType) => links.find((link) => link.linkType === type)?.targetId;
    const tenantId = getTenantIdOrDefault();
    const values: Values = {};
    const set = (name: DocumentVariable, value: unknown) => {
      const resolved = text(value);

      if (resolved !== undefined) values[name] = resolved;
    };
    const date = (value: unknown) => (value ? format.date(value as Date | string) : undefined);
    const address = (row: Row | undefined) =>
      [
        row?.['address_line_1'],
        row?.['address_line_2'],
        [row?.['postal_code'], row?.['city']].filter((part) => text(part)).join(' '),
        row?.['country'] ? format.country(String(row['country'])) : undefined,
      ]
        .map(text)
        .filter(Boolean)
        .join(', ');

    // Document
    set('document.number', document.number);
    set('document.title', document.title);
    set('document.date', date(context.date ?? document.sentAt ?? new Date()));

    // Issuer
    const issuer = this.issuerConfig.getConfig();

    set('issuer.name', issuer.name);
    set(
      'issuer.address',
      address({
        address_line_1: issuer.addressLine1,
        address_line_2: issuer.addressLine2,
        postal_code: issuer.postalCode,
        city: issuer.city,
        country: issuer.country,
      }),
    );
    set('issuer.vatId', issuer.vatId);
    set('issuer.email', issuer.email);

    // Linked objects
    const offer = await this.one(
      `SELECT o.offer_number, o.archived_at, o.created_at, o.total_gross, o.currency, o.user_id
       FROM billing_offers o INNER JOIN users u ON u.id = o.user_id WHERE o.id = $1 AND u.tenant_id = $2`,
      linked(DocumentLinkType.OFFER),
      tenantId,
    );

    set('offer.number', offer?.['offer_number']);
    set('offer.date', date(offer?.['archived_at'] ?? offer?.['created_at']));

    if (offer) set('offer.total', format.amount(offer['total_gross'] as string, offer['currency'] as string));

    const subscription = await this.one(
      `SELECT s.number, s.current_period_start, s.created_at, s.user_id, plan.name AS plan_name
       FROM billing_subscriptions s INNER JOIN users u ON u.id = s.user_id
       LEFT JOIN billing_service_plans plan ON plan.id = s.plan_id
       WHERE s.id = $1 AND u.tenant_id = $2`,
      linked(DocumentLinkType.SUBSCRIPTION),
      tenantId,
    );

    set('subscription.number', subscription?.['number']);
    set('subscription.plan', subscription?.['plan_name']);
    set('subscription.startDate', date(subscription?.['current_period_start'] ?? subscription?.['created_at']));

    const order = await this.one(
      `SELECT o.order_number, o.created_at, o.user_id FROM billing_article_orders o WHERE o.id = $1 AND o.tenant_id = $2`,
      linked(DocumentLinkType.ARTICLE_ORDER),
      tenantId,
    );

    set('order.number', order?.['order_number']);
    set('order.date', date(order?.['created_at']));

    const ticket = await this.one(
      `SELECT t.project_id FROM billing_project_tickets t INNER JOIN billing_projects p ON p.id = t.project_id
       INNER JOIN users u ON u.id = p.user_id WHERE t.id = $1 AND u.tenant_id = $2`,
      linked(DocumentLinkType.PROJECT_TICKET),
      tenantId,
    );
    const project = await this.one(
      `SELECT p.name, p.customer_project_reference, p.user_id FROM billing_projects p
       INNER JOIN users u ON u.id = p.user_id WHERE p.id = $1 AND u.tenant_id = $2`,
      linked(DocumentLinkType.PROJECT) ?? (ticket?.['project_id'] as string | undefined),
      tenantId,
    );

    set('project.name', project?.['name']);
    // Projects have no own number: the customer's project reference is the number printed on project documents.
    set('project.number', project?.['customer_project_reference']);

    const invoice = await this.one(
      `SELECT i.invoice_number, i.issued_at, i.created_at, i.total_gross, i.currency, i.user_id
       FROM billing_invoices i INNER JOIN users u ON u.id = i.user_id WHERE i.id = $1 AND u.tenant_id = $2`,
      linked(DocumentLinkType.INVOICE),
      tenantId,
    );

    set('invoice.number', invoice?.['invoice_number']);
    set('invoice.date', date(invoice?.['issued_at'] ?? invoice?.['created_at']));

    if (invoice) set('invoice.total', format.amount(invoice['total_gross'] as string, invoice['currency'] as string));

    const contract = await this.one(
      `SELECT c.supplier_id FROM billing_supplier_contracts c INNER JOIN billing_supplier_profiles s
       ON s.id = c.supplier_id WHERE c.id = $1 AND s.tenant_id = $2`,
      linked(DocumentLinkType.SUPPLIER_CONTRACT),
      tenantId,
    );
    const supplier = await this.one(
      `SELECT s.company, s.first_name, s.last_name, s.supplier_number FROM billing_supplier_profiles s
       WHERE s.id = $1 AND s.tenant_id = $2`,
      linked(DocumentLinkType.SUPPLIER_PROFILE) ?? (contract?.['supplier_id'] as string | undefined),
      tenantId,
    );

    set('supplier.name', text(supplier?.['company']) ?? personName(supplier));
    set('supplier.number', supplier?.['supplier_number']);

    const vehicle = await this.one(
      `SELECT v.license_plate FROM billing_vehicles v WHERE v.id = $1 AND v.tenant_id = $2`,
      linked(DocumentLinkType.VEHICLE),
      tenantId,
    );

    set('vehicle.licensePlate', vehicle?.['license_plate']);

    const reference = await this.one(
      `SELECT r.value, r.user_id FROM billing_customer_references r WHERE r.id = $1 AND r.tenant_id = $2`,
      linked(DocumentLinkType.CUSTOMER_REFERENCE),
      tenantId,
    );

    set('reference.value', reference?.['value']);

    // Employee: linked employee profile, else the first employee party.
    const employee =
      (await this.one(
        `SELECT e.first_name, e.last_name, e.employee_number FROM billing_employee_profiles e
         WHERE e.id = $1 AND e.tenant_id = $2`,
        linked(DocumentLinkType.EMPLOYEE_PROFILE),
        tenantId,
      )) ??
      (await this.one(
        `SELECT e.first_name, e.last_name, e.employee_number FROM billing_employee_profiles e
         WHERE e.user_id = $1 AND e.tenant_id = $2`,
        parties.find((party) => party.kind === DocumentPartyKind.EMPLOYEE)?.userId ?? undefined,
        tenantId,
      ));
    const employeeParty = parties.find((party) => party.kind === DocumentPartyKind.EMPLOYEE);

    set('employee.name', personName(employee) ?? employeeParty?.name);
    set('employee.number', employee?.['employee_number']);

    // Customer: linked customer profile, else the customer of a linked object, a customer party, the document's customer.
    const customerSql = `SELECT p.first_name, p.last_name, p.company, p.customer_number, p.email, p.vat_id,
        p.address_line_1, p.address_line_2, p.postal_code, p.city, p.country, u.email AS user_email
      FROM billing_customer_profiles p INNER JOIN users u ON u.id = p.user_id`;
    const customerUserId =
      [offer, subscription, order, project, invoice, reference]
        .map((row) => row?.['user_id'] as string | undefined)
        .find(Boolean) ??
      parties.find((party) => party.kind === DocumentPartyKind.CUSTOMER)?.userId ??
      document.customerUserId ??
      undefined;
    const customer =
      (await this.one(
        `${customerSql} WHERE p.id = $1 AND u.tenant_id = $2`,
        linked(DocumentLinkType.CUSTOMER_PROFILE),
        tenantId,
      )) ?? (await this.one(`${customerSql} WHERE p.user_id = $1 AND u.tenant_id = $2`, customerUserId, tenantId));

    if (customer) {
      set('customer.name', personName(customer) ?? customer['company']);
      set('customer.company', customer['company']);
      set('customer.number', customer['customer_number']);
      set('customer.address', address(customer));
      set('customer.email', text(customer['email']) ?? customer['user_email']);
      set('customer.vatId', customer['vat_id']);
    }

    return values as Record<string, string>;
  }

  private async one(sql: string, id: string | null | undefined, tenantId: string): Promise<Row | undefined> {
    if (!id) return undefined;

    const rows = (await this.dataSource.manager.query(sql, [id, tenantId])) as Row[];

    return rows?.[0];
  }
}
