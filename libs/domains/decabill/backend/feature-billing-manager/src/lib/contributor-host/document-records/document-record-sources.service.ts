import type { DocumentRecordsApi, DocumentRecordSource } from '@decabill/documents-api';
import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager } from 'typeorm';

import {
  customerRecords,
  customerReferenceRecords,
  employeeRecords,
  inventoryRecords,
  invoiceRecords,
  offerRecords,
  orderRecords,
  projectRecords,
  subscriptionRecords,
  supplierRecords,
  vehicleRecords,
} from './document-records.utils';

/** What documents can be linked to and is not an area yet. Each area takes its function along when it moves. */
@Injectable()
export class DocumentRecordSourcesService implements DocumentRecordsApi {
  private readonly sources: readonly DocumentRecordSource<EntityManager>[];

  constructor(@InjectDataSource() dataSource: DataSource) {
    this.sources = [
      offerRecords,
      subscriptionRecords,
      orderRecords,
      invoiceRecords,
      projectRecords,
      supplierRecords,
      vehicleRecords,
      inventoryRecords,
      customerReferenceRecords,
      employeeRecords,
      customerRecords,
    ].map((createSource) => createSource(dataSource));
  }

  listRecordSources(): readonly DocumentRecordSource<EntityManager>[] {
    return this.sources;
  }
}
