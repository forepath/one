import { DocumentStatus } from '@decabill/documents-api';
import { getTenantIdOrDefault } from '@forepath/shared/backend/util-http-context';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, Repository } from 'typeorm';

import { DocumentEntity } from '../entities/document.entity';
import type { DocumentDeliveryChannel } from '../types/document-delivery.types';

/**
 * Delivery claim of the final copy of a completed document (`delivered_at` / `delivered_via`), the counterpart of the
 * `sent_at` claims of invoices and offers: the explicit Send action (spooler `document.send`, email or letter) claims
 * it once; a failed or cancelled delivery releases it again.
 */
@Injectable()
export class DocumentDeliveryClaimsRepository {
  constructor(@InjectRepository(DocumentEntity) private readonly documents: Repository<DocumentEntity>) {}

  async findById(id: string): Promise<DocumentEntity | null> {
    return await this.documents.findOne({ where: { id, tenantId: getTenantIdOrDefault() } });
  }

  /** Claims an undelivered, completed document; `false` when it was delivered meanwhile. */
  async claim(id: string, at: Date, channel: DocumentDeliveryChannel): Promise<boolean> {
    const result = await this.documents.update(
      { id, tenantId: getTenantIdOrDefault(), status: DocumentStatus.COMPLETED, deliveredAt: IsNull() },
      { deliveredAt: at, deliveredVia: channel },
    );

    return Boolean(result.affected);
  }

  /** Releases the claim made at `at` (only while it is still that claim). */
  async release(id: string, at: Date): Promise<boolean> {
    const result = await this.documents.update(
      { id, tenantId: getTenantIdOrDefault(), deliveredAt: at },
      { deliveredAt: null, deliveredVia: null },
    );

    return Boolean(result.affected);
  }
}
