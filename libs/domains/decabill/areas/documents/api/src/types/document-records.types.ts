import type { DocumentVariable } from '../constants/document-variables.constants';
import type { DocumentLinkType } from '../constants/documents.constants';

import type { DocumentLanguage } from './document-definition.types';

/** A record that a document is linked to. */
export interface DocumentLinkTarget {
  /** Number, name or license plate. */
  label: string | null;
  /** The customer that the record belongs to. */
  customerUserId: string | null;
}

/** What the values of a document are looked up with. */
export interface DocumentValuesQuery {
  readonly tenantId: string;
  /** Dates, amounts and countries are written in this language. */
  readonly language: DocumentLanguage;
  /** The first linked record of each kind. */
  readonly links: Readonly<Partial<Record<DocumentLinkType, string>>>;
  /** Customer of a record that answered before, otherwise of a party or the document. */
  readonly customerUserId: string | null;
  /** The first employee who takes part. */
  readonly employeeUserId: string | null;
}

export interface DocumentValues {
  readonly values: Partial<Record<DocumentVariable, string>>;
  /** The customer that the linked record belongs to. */
  readonly customerUserId?: string | null;
}

/**
 * What a business area tells documents about its records. All answers are limited to the given tenant. On the server
 * `Manager` is the `EntityManager`.
 */
export interface DocumentRecordSource<Manager = unknown> {
  readonly linkTypes: readonly DocumentLinkType[];
  findTarget(
    linkType: DocumentLinkType,
    targetId: string,
    tenantId: string,
    manager?: Manager,
  ): Promise<DocumentLinkTarget | null>;
  /** Values for variables such as `{{offer.number}}`. Missing ones keep a document from being sent. */
  findValues?(query: DocumentValuesQuery): Promise<DocumentValues>;
}

export interface DocumentRecordsApi {
  listRecordSources(): readonly DocumentRecordSource[];
}
