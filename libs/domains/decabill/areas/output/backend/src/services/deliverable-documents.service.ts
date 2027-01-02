import {
  DELIVERABLE_DOCUMENTS,
  type DeliverableDocumentKind,
  type DeliverableDocumentSource,
  type DeliverableDocumentType,
  permanentSpoolError,
} from '@decabill/output-api';
import { Registrations } from '@forepath/shared/backend/util-contributors';
import { Injectable } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';

/** Documents that can be sent to customers. The areas bring their own ones. */
@Injectable()
export class DeliverableDocumentsService {
  constructor(
    private readonly registrations: Registrations,
    private readonly moduleRef: ModuleRef,
  ) {}

  find(type: string): DeliverableDocumentKind | null {
    const kinds = this.registrations.contributions(DELIVERABLE_DOCUMENTS).map(({ value }) => value);

    return kinds.find((entry) => entry.type === type) ?? null;
  }

  /** English name for jobs and the audit log. */
  getTitle(type: DeliverableDocumentType): string {
    return this.get(type).title;
  }

  getSource(type: DeliverableDocumentType): DeliverableDocumentSource<Buffer> {
    return this.moduleRef.get<DeliverableDocumentSource<Buffer>>(this.get(type).source, { strict: false });
  }

  private get(type: DeliverableDocumentType): DeliverableDocumentKind {
    const found = this.find(type);

    if (!found) throw permanentSpoolError(`Documents of the kind ${type} cannot be sent`);

    return found;
  }
}
