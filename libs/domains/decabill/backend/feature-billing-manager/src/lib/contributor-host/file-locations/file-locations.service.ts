import type { FileLocation, FileLocationsApi } from '@decabill/files-api';
import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

import {
  listBankImportFiles,
  listDatevFiles,
  listInventoryDocuments,
  listInvoiceFiles,
  listOfferFiles,
  listSupplierInvoiceFiles,
  listTicketAttachments,
  listUnifiedDatevFiles,
} from './file-locations.utils';

/** The order decides which of two files with the same path the file explorer finds first. */
const TOPICS = [
  listInvoiceFiles,
  listOfferFiles,
  listSupplierInvoiceFiles,
  listDatevFiles,
  listTicketAttachments,
  listInventoryDocuments,
  listBankImportFiles,
] as const;

/** Lists the files of everything that is not an area yet. Each area takes its function along when it moves. */
@Injectable()
export class FileLocationsService implements FileLocationsApi {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  async listFiles(tenantId: string): Promise<FileLocation[]> {
    const files: FileLocation[] = [];

    for (const listTopic of TOPICS) files.push(...(await listTopic(this.dataSource, tenantId)));

    return files;
  }

  async listUnifiedFiles(): Promise<FileLocation[]> {
    return await listUnifiedDatevFiles(this.dataSource);
  }
}
