import type {
  ArchivedExport,
  NewSpoolJob,
  OutputApi,
  PostalAvailability,
  PreferredLetterRequest,
  SendDocumentRequest,
  SpoolJob,
  SpoolJobStatus,
  SpoolOutput,
} from '@decabill/output-api';
import type { FileStorageScope } from '@forepath/shared/backend/util-file-storage';
import { Injectable } from '@nestjs/common';

import { PostalLettersRepository } from '../repositories/postal-letters.repository';
import { toSpoolJob } from '../utils/spool-jobs.utils';

import { DocumentDeliveryService } from './document-delivery.service';
import { ExportArchiveService } from './export-archive.service';
import { PostalProvidersService } from './postal-providers.service';
import { PreferredLettersService } from './preferred-letters.service';
import { SpoolerService } from './spooler.service';

/** What other areas use. */
@Injectable()
export class OutputApiService implements OutputApi<Buffer> {
  constructor(
    private readonly spooler: SpoolerService,
    private readonly delivery: DocumentDeliveryService,
    private readonly preferredLetters: PreferredLettersService,
    private readonly providers: PostalProvidersService,
    private readonly archive: ExportArchiveService,
    private readonly letters: PostalLettersRepository,
  ) {}

  async createJob(job: NewSpoolJob): Promise<SpoolJob> {
    return toSpoolJob(await this.spooler.create(job));
  }

  async sendDocument(request: SendDocumentRequest): Promise<SpoolJob> {
    return toSpoolJob(await this.delivery.send(request));
  }

  async sendPreferredLetter(request: PreferredLetterRequest): Promise<string | null> {
    return await this.preferredLetters.sendIfPreferred(request);
  }

  getPostalAvailability(): PostalAvailability {
    return this.providers.getAvailability();
  }

  async archiveExport(scope: string, ownerTenantId: string, output: SpoolOutput<Buffer>): Promise<ArchivedExport> {
    return await this.archive.archive(scope as FileStorageScope, ownerTenantId, output);
  }

  async countJobs(): Promise<Partial<Record<SpoolJobStatus, number>>> {
    return await this.spooler.countByStatus();
  }

  async countLetters(): Promise<Record<string, number>> {
    return await this.letters.countByStatus();
  }
}
