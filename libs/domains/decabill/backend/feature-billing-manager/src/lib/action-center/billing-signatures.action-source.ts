import {
  limitActionCenterSql,
  taskGroup,
  toCount,
  toIsoString,
  type ActionCenterCollectContext,
  type ActionCenterGroupDraft,
  type ActionCenterItem,
  type ActionCenterSource,
  type ActionCenterSqlRunner,
  type ActionCenterTaskDefinition,
} from '@forepath/shared/backend';
import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';

import { DECABILL_ACTION_TYPES as T } from './decabill-action-center.types';

/** Documents in progress that expire within this many days are flagged. */
export const DOCUMENT_EXPIRY_WARNING_DAYS = 3;

/** Declined documents stay listed this long. */
export const DOCUMENT_DECLINED_LOOKBACK_DAYS = 14;

/**
 * Item parameter that limits "awaiting your signature" items to their signer: the viewer restriction of the billing
 * action center (`resolveBillingActionCenterViewer`, gateway) only lets the signing employee see them.
 */
export const DOCUMENT_SIGNER_PARAM = 'signerUserId';

interface DocumentRow {
  id: string;
  document_id: string;
  number: string;
  title: string;
  signer_user_id?: string | null;
  at: Date | string | null;
  expires_at?: Date | string | null;
  total: string;
}

/**
 * Signable documents: employee signatures awaiting the viewer (one item per invited employee party, restricted to its
 * signer), documents in progress that expire soon, and recently declined documents.
 */
@Injectable()
export class BillingSignaturesActionSource implements ActionCenterSource {
  readonly key = 'decabill.signatures';
  readonly types = [T.documentsAwaitingSignature, T.documentsExpiring, T.documentsDeclined];

  private readonly sql: ActionCenterSqlRunner;

  constructor(dataSource: DataSource) {
    this.sql = limitActionCenterSql(dataSource);
  }

  async collect(context: ActionCenterCollectContext): Promise<ActionCenterGroupDraft[]> {
    const groups = await Promise.all([this.awaitingSignature(context), this.expiring(context), this.declined(context)]);

    return groups.flat();
  }

  /** Invited / viewing employee signers of documents in progress (the item limit is per tenant). */
  private async awaitingSignature(context: ActionCenterCollectContext): Promise<ActionCenterGroupDraft[]> {
    const rows: DocumentRow[] = await this.sql.query(
      `SELECT p.id, d.id AS document_id, d.number, d.title, p.user_id AS signer_user_id, p.invited_at AS at,
              d.expires_at, COUNT(*) OVER () AS total
         FROM billing_document_parties p
         JOIN billing_documents d ON d.id = p.document_id AND d.tenant_id = $1
        WHERE p.tenant_id = $1 AND p.kind = 'employee' AND p.action = 'sign' AND p.user_id IS NOT NULL
          AND p.status IN ('invited', 'viewed') AND d.status = 'in_progress'
        ORDER BY p.invited_at ASC NULLS LAST
        LIMIT $2`,
      [context.scopeKey, context.itemLimit],
    );

    return this.group({ type: T.documentsAwaitingSignature, category: 'documents', severity: 'warning' }, rows);
  }

  private async expiring(context: ActionCenterCollectContext): Promise<ActionCenterGroupDraft[]> {
    const until = new Date(context.now.getTime() + DOCUMENT_EXPIRY_WARNING_DAYS * 86_400_000);
    const rows: DocumentRow[] = await this.sql.query(
      `SELECT d.id, d.id AS document_id, d.number, d.title, d.expires_at AS at, d.expires_at,
              COUNT(*) OVER () AS total
         FROM billing_documents d
        WHERE d.tenant_id = $1 AND d.status = 'in_progress' AND d.expires_at > $3 AND d.expires_at <= $4
        ORDER BY d.expires_at ASC
        LIMIT $2`,
      [context.scopeKey, context.itemLimit, context.now, until],
    );

    return this.group({ type: T.documentsExpiring, category: 'documents', severity: 'info' }, rows);
  }

  private async declined(context: ActionCenterCollectContext): Promise<ActionCenterGroupDraft[]> {
    const since = new Date(context.now.getTime() - DOCUMENT_DECLINED_LOOKBACK_DAYS * 86_400_000);
    const rows: DocumentRow[] = await this.sql.query(
      `SELECT d.id, d.id AS document_id, d.number, d.title, d.declined_at AS at, COUNT(*) OVER () AS total
         FROM billing_documents d
        WHERE d.tenant_id = $1 AND d.status = 'declined' AND d.declined_at >= $3
        ORDER BY d.declined_at DESC
        LIMIT $2`,
      [context.scopeKey, context.itemLimit, since],
    );

    return this.group({ type: T.documentsDeclined, category: 'documents', severity: 'danger' }, rows);
  }

  private group(definition: ActionCenterTaskDefinition, rows: DocumentRow[]): ActionCenterGroupDraft[] {
    const items: ActionCenterItem[] = rows.map((row) => ({
      id: row.id,
      occurredAt: toIsoString(row.at),
      params: {
        documentId: row.document_id,
        number: row.number,
        title: row.title,
        ...(row.expires_at !== undefined ? { expiresAt: toIsoString(row.expires_at) } : {}),
        ...(row.signer_user_id ? { [DOCUMENT_SIGNER_PARAM]: row.signer_user_id } : {}),
      },
    }));

    return taskGroup(definition, rows.length ? toCount(rows[0].total) : 0, items);
  }
}
