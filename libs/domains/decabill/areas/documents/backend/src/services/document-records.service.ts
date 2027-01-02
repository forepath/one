import {
  DOCUMENT_RECORD_SOURCES,
  DOCUMENT_RECORDS,
  type DocumentLinkTarget,
  DocumentLinkType,
  type DocumentRecordsApi,
  type DocumentRecordSource,
  type DocumentValues,
  type DocumentValuesQuery,
} from '@decabill/documents-api';
import { Registrations } from '@forepath/shared/backend/util-contributors';
import { Inject, Injectable, Optional } from '@nestjs/common';
import type { EntityManager } from 'typeorm';

/**
 * Whose customer a document addresses: the one of the first linked record in this order. Customers come last because
 * they answer for the customer that was found before.
 */
const VALUE_ORDER: readonly DocumentLinkType[] = [
  DocumentLinkType.OFFER,
  DocumentLinkType.SUBSCRIPTION,
  DocumentLinkType.ARTICLE_ORDER,
  DocumentLinkType.PROJECT,
  DocumentLinkType.INVOICE,
  DocumentLinkType.SUPPLIER_PROFILE,
  DocumentLinkType.VEHICLE,
  DocumentLinkType.CUSTOMER_REFERENCE,
  DocumentLinkType.EMPLOYEE_PROFILE,
  DocumentLinkType.CUSTOMER_PROFILE,
];
const positionOf = ({ linkTypes }: DocumentRecordSource): number =>
  Math.min(
    ...linkTypes.map((type) => VALUE_ORDER.indexOf(type)).filter((position) => position >= 0),
    VALUE_ORDER.length,
  );

/** The records of all business areas that documents can be linked to. */
@Injectable()
export class DocumentRecordsService {
  constructor(
    private readonly registrations: Registrations,
    @Optional() @Inject(DOCUMENT_RECORD_SOURCES) private readonly application?: DocumentRecordsApi,
  ) {}

  /** `null` when the record does not exist in the tenant, or when nobody knows this kind of record. */
  async findTarget(
    linkType: DocumentLinkType,
    targetId: string,
    tenantId: string,
    manager?: EntityManager,
  ): Promise<DocumentLinkTarget | null> {
    const source = this.listSources().find(({ linkTypes }) => linkTypes.includes(linkType));

    return (await source?.findTarget(linkType, targetId, tenantId, manager)) ?? null;
  }

  /** Values of the linked records for the variables of a document. */
  async listValues(query: DocumentValuesQuery): Promise<DocumentValues['values']> {
    const sources = this.listSources().sort((a, b) => positionOf(a) - positionOf(b));
    let linkedCustomer: string | null = null;
    let values: DocumentValues['values'] = {};

    for (const source of sources) {
      const found: DocumentValues | undefined = await source.findValues?.({
        ...query,
        customerUserId: linkedCustomer ?? query.customerUserId,
      });

      linkedCustomer ??= found?.customerUserId ?? null;
      values = { ...values, ...found?.values };
    }

    return values;
  }

  private listSources(): DocumentRecordSource<EntityManager>[] {
    return [
      ...(this.application?.listRecordSources() ?? []),
      ...this.registrations.contributions(DOCUMENT_RECORDS).map(({ value }) => value),
    ];
  }
}
