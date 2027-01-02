import { createHash } from 'node:crypto';

import { FILES_API, type FilesApi } from '@decabill/files-api';
import { type ArchivedExport, type SpoolOutput, toSpoolFileName } from '@decabill/output-api';
import { SIGNING_API, type SigningApi } from '@decabill/signing-api';
import { type FileStorageScope, FileStorageService } from '@forepath/shared/backend/util-file-storage';
import { runWithTenantId } from '@forepath/shared/backend/util-http-context';
import { Inject, Injectable } from '@nestjs/common';

/** Keeps created exports in the file explorer, where everybody can check that nobody has changed them. */
@Injectable()
export class ExportArchiveService {
  constructor(
    private readonly fileStorage: FileStorageService,
    @Inject(FILES_API) private readonly files: FilesApi,
    @Inject(SIGNING_API) private readonly signing: SigningApi<Buffer>,
  ) {}

  /** PDFs are sealed first. `output` gets the sealed content, so the download is the file in the archive. */
  async archive(
    scope: FileStorageScope,
    ownerTenantId: string,
    output: SpoolOutput<Buffer>,
    now = new Date(),
  ): Promise<ArchivedExport> {
    output.content = await runWithTenantId(ownerTenantId, () =>
      this.signing.seal(output.content, { tenantId: ownerTenantId }),
    );

    const storageKey = [
      toSpoolFileName(ownerTenantId, 'tenant'),
      now.toISOString().slice(0, 4),
      `${this.prefixOf(output.content, now)}-${toSpoolFileName(output.fileName, 'export')}`,
    ].join('/');

    await this.fileStorage.writeFile(scope, storageKey, output.content);

    const { id } = await runWithTenantId(ownerTenantId, () =>
      this.files.registerFromBuffer({ tenantId: ownerTenantId, scope, storageKey, content: output.content }),
    );

    return { storedFileId: id, storageKey };
  }

  /** Time and content, so that two exports never have the same name. */
  private prefixOf(content: Buffer, now: Date): string {
    const stamp = now.toISOString().replace(/[-:]/g, '').replace(/\..+$/, '').replace('T', '-');

    return `${stamp}-${createHash('sha256').update(content).digest('hex').slice(0, 8)}`;
  }
}
