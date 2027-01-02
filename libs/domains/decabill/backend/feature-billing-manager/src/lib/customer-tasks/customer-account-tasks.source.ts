import type { CustomerTask, CustomerTaskContext } from '@forepath/decabill/backend/util-contributor-host';
import { toDateString, toIsoString } from '@forepath/shared/backend';
import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

import { CUSTOMER_TASK_TYPES as T, EXPIRES_SOON_DAYS, INVOICE_DUE_SOON_DAYS } from './customer-tasks.constants';

const DAY_MS = 86_400_000;

interface InvoiceRow {
  id: string;
  invoice_number: string | null;
  balance_due: string;
  currency: string;
  due_date: Date | string | null;
  overdue: boolean;
}

interface ExpiringRow {
  id: string;
  number: string | null;
  title?: string;
  at: Date | null;
  expires_at: Date | null;
}

interface DomainRow {
  id: string;
  subscription_id: string;
  subscription_item_id: string;
  name: string;
  updated_at: Date;
  nameservers: boolean;
}

interface AccountRow {
  id: string;
  name: string;
  kind: 'cloud' | 'dns';
  updated_at: Date;
}

/** Tasks from the customer's own invoices, offers, documents, domains and connected provider accounts. */
@Injectable()
export class CustomerAccountTasksSource {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  async collect(context: CustomerTaskContext): Promise<CustomerTask[]> {
    const { mayRead } = context;
    const tasks = await Promise.all([
      mayRead('invoices:read') ? this.invoices(context) : [],
      mayRead('offers:read') ? this.offers(context) : [],
      mayRead('documents:read') ? this.documents(context) : [],
      mayRead('domains:read') ? this.domains(context) : [],
      mayRead('cloud_accounts:read') ? this.accounts(context) : [],
    ]);

    return tasks.flat();
  }

  /** Overdue invoices, and those due soon unless they are collected automatically. */
  private async invoices({ tenantId, userId, now, limit }: CustomerTaskContext): Promise<CustomerTask[]> {
    const rows: InvoiceRow[] = await this.dataSource.query(
      `SELECT i.id, i.invoice_number, i.balance_due, i.currency, i.due_date,
              (i.status = 'overdue' OR COALESCE(i.due_date < $3::date, false)) AS overdue
         FROM billing_invoices i
         JOIN users u ON u.id = i.user_id AND u.tenant_id = $1
         LEFT JOIN billing_customer_profiles cp ON cp.user_id = i.user_id
        WHERE i.user_id = $2 AND i.status IN ('issued', 'partially_paid', 'overdue') AND i.balance_due > 0
          AND (
            i.status = 'overdue' OR i.due_date < $3::date
            OR (i.due_date <= $4::date
                AND NOT (COALESCE(cp.auto_billing_enabled, false) AND i.auto_payment_status <> 'exhausted'))
          )
        ORDER BY i.due_date ASC NULLS LAST
        LIMIT $5`,
      [tenantId, userId, dateOf(now), dateOf(new Date(now.getTime() + INVOICE_DUE_SOON_DAYS * DAY_MS)), limit],
    );

    return rows.map((row) => ({
      type: row.overdue ? T.invoiceOverdue : T.invoiceDue,
      itemId: row.id,
      severity: row.overdue ? 'danger' : 'warning',
      occurredAt: toIsoString(row.due_date),
      params: {
        invoiceId: row.id,
        number: row.invoice_number,
        amount: Number(row.balance_due),
        currency: row.currency,
        dueDate: toDateString(row.due_date),
      },
    }));
  }

  /** Offers waiting for the customer's decision (same rule as the pending offers page). */
  private async offers({ tenantId, userId, now, limit }: CustomerTaskContext): Promise<CustomerTask[]> {
    const rows: ExpiringRow[] = await this.dataSource.query(
      `SELECT o.id, o.offer_number AS number, o.archived_at AS at, o.expires_at
         FROM billing_offers o
         JOIN users u ON u.id = o.user_id AND u.tenant_id = $1
        WHERE o.user_id = $2 AND o.status = 'archived' AND (o.expires_at IS NULL OR o.expires_at > $3)
        ORDER BY o.expires_at ASC NULLS LAST
        LIMIT $4`,
      [tenantId, userId, now, limit],
    );

    return rows.map((row) => ({
      type: T.offerPending,
      itemId: row.id,
      severity: expiresSoon(row.expires_at, now) ? 'warning' : 'info',
      occurredAt: toIsoString(row.at),
      params: { offerId: row.id, number: row.number, expiresAt: toIsoString(row.expires_at) },
    }));
  }

  /** Documents the customer is invited to sign; signatures as an employee stay in the action center. */
  private async documents({ tenantId, userId, now, limit }: CustomerTaskContext): Promise<CustomerTask[]> {
    const rows: ExpiringRow[] = await this.dataSource.query(
      `SELECT d.id, d.number, d.title, MIN(p.invited_at) AS at, d.expires_at
         FROM billing_document_parties p
         JOIN billing_documents d ON d.id = p.document_id AND d.tenant_id = p.tenant_id
        WHERE p.tenant_id = $1 AND p.user_id = $2 AND p.kind = 'customer' AND p.action = 'sign'
          AND p.status IN ('invited', 'viewed') AND d.status = 'in_progress'
          AND (d.expires_at IS NULL OR d.expires_at > $3)
        GROUP BY d.id
        ORDER BY MIN(p.invited_at) ASC NULLS LAST
        LIMIT $4`,
      [tenantId, userId, now, limit],
    );

    return rows.map((row) => ({
      type: T.documentSign,
      itemId: row.id,
      severity: 'warning',
      occurredAt: toIsoString(row.at),
      params: {
        documentId: row.id,
        number: row.number,
        title: row.title ?? null,
        expiresAt: toIsoString(row.expires_at),
      },
    }));
  }

  /** Domains that wait for the customer: the owner's confirmation or usable nameservers. */
  private async domains({ tenantId, userId, limit }: CustomerTaskContext): Promise<CustomerTask[]> {
    const rows: DomainRow[] = await this.dataSource.query(
      `SELECT d.id, d.subscription_id, d.subscription_item_id, d.name, d.updated_at,
              (d.activated_at IS NULL) AS nameservers
         FROM billing_domains d
        WHERE d.tenant_id = $1 AND d.user_id = $2 AND d.status <> 'ended' AND d.contract_ended_at IS NULL
          AND ((d.activated_at IS NOT NULL AND d.owner_verification_pending = true)
            OR (d.activated_at IS NULL AND d.error_code = 'nameservers_required'))
        ORDER BY d.updated_at ASC
        LIMIT $3`,
      [tenantId, userId, limit],
    );

    return rows.map((row) => ({
      type: row.nameservers ? T.domainNameserversRequired : T.domainOwnerUnverified,
      itemId: row.id,
      severity: 'warning',
      occurredAt: toIsoString(row.updated_at),
      params: { subscriptionId: row.subscription_id, serviceItemId: row.subscription_item_id, name: row.name },
    }));
  }

  /** Own provider accounts whose credentials were refused; accounts locked by staff cannot be repaired by customers. */
  private async accounts({ tenantId, userId, limit }: CustomerTaskContext): Promise<CustomerTask[]> {
    const rows: AccountRow[] = await this.dataSource.query(
      `SELECT x.* FROM (
         SELECT c.id, c.name, 'cloud' AS kind, c.updated_at FROM billing_customer_cloud_accounts c
          WHERE c.tenant_id = $1 AND c.user_id = $2 AND c.status = 'invalid' AND c.is_active AND c.locked_at IS NULL
         UNION ALL
         SELECT a.id, a.name, 'dns' AS kind, a.updated_at FROM billing_customer_dns_accounts a
          WHERE a.tenant_id = $1 AND a.user_id = $2 AND a.status = 'invalid' AND a.is_active AND a.locked_at IS NULL
       ) x
       ORDER BY x.updated_at ASC
       LIMIT $3`,
      [tenantId, userId, limit],
    );

    return rows.map((row) => ({
      type: row.kind === 'dns' ? T.dnsAccountInvalid : T.cloudAccountInvalid,
      itemId: row.id,
      severity: 'danger',
      occurredAt: toIsoString(row.updated_at),
      params: { accountId: row.id, name: row.name },
    }));
  }
}

function dateOf(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function expiresSoon(expiresAt: Date | null, now: Date): boolean {
  return expiresAt !== null && new Date(expiresAt).getTime() - now.getTime() <= EXPIRES_SOON_DAYS * DAY_MS;
}
