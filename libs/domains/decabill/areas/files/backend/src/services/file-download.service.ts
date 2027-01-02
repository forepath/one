import { type FileStorageScope, FileStorageService } from '@forepath/shared/backend/util-file-storage';
import { BadRequestException, Injectable, Logger, NotFoundException, PayloadTooLargeException } from '@nestjs/common';

import {
  ADMIN_FILE_MANAGER_MAX_ARCHIVE_BYTES,
  ADMIN_FILE_MANAGER_MAX_ARCHIVE_ENTRIES,
} from '../constants/file-explorer.constants';
import type { FileDownload, ListedFile } from '../types/file-explorer.types';
import { guessContentType, normalizeAdminFilePath } from '../utils/file-explorer-path.utils';
import { createZip } from '../utils/zip.utils';

import { FileViewService } from './file-view.service';
import { StoredFileRegistryService } from './stored-file-registry.service';
import { StoredFileSignaturesService } from './stored-file-signatures.service';

/** Hands out single files and whole folders. Only files that the view lists can be read. */
@Injectable()
export class FileDownloadService {
  private readonly logger = new Logger(FileDownloadService.name);

  constructor(
    private readonly views: FileViewService,
    private readonly registry: StoredFileRegistryService,
    private readonly signatures: StoredFileSignaturesService,
    private readonly fileStorage: FileStorageService,
  ) {}

  async downloadFile(rawPath?: string, rawView?: string, viewTenantId?: string): Promise<FileDownload> {
    const view = this.views.resolveView(rawView);
    const { path } = normalizeAdminFilePath(rawPath);
    const file = (await this.views.listFiles(view, viewTenantId)).find(({ virtualPath }) => virtualPath === path);

    if (!file) {
      throw new NotFoundException('File not found');
    }

    const fileName = path.split('/').pop() || 'download';

    return { buffer: await this.read(file), fileName, contentType: guessContentType(fileName) };
  }

  /** By the document id that is printed on a document, or by the long one. */
  async downloadByDocumentId(rawDocumentId?: string): Promise<FileDownload> {
    const documentId = (rawDocumentId ?? '').trim().toLowerCase();

    if (!/^[a-f0-9]{7}$/.test(documentId) && !/^[a-f0-9]{40}$/.test(documentId)) {
      throw new BadRequestException('Document ID must be a 7-character or 40-character hex value');
    }

    const rows = this.views.filterReadable(await this.registry.listByDocumentId(documentId));

    if (rows.length === 0) {
      throw new NotFoundException('No file found for this document ID');
    }

    if (rows.length > 1) {
      throw new BadRequestException('Multiple files match this document ID; use the full document hash');
    }

    const [{ scope, storageKey }] = rows;
    const fileName = storageKey.split('/').filter(Boolean).pop() || 'download';
    const buffer = await this.read({ scope: scope as FileStorageScope, storageKey });

    return { buffer, fileName, contentType: guessContentType(fileName) };
  }

  async downloadArchive(rawPath?: string, rawView?: string, viewTenantId?: string): Promise<FileDownload> {
    const view = this.views.resolveView(rawView);
    const { path } = normalizeAdminFilePath(rawPath);
    const prefix = path ? `${path}/` : '';
    const files = (await this.views.listFiles(view, viewTenantId)).filter(({ virtualPath }) =>
      virtualPath.startsWith(prefix),
    );

    if (files.length === 0) {
      throw new NotFoundException('Folder not found or empty');
    }

    if (files.length > ADMIN_FILE_MANAGER_MAX_ARCHIVE_ENTRIES) {
      throw new PayloadTooLargeException('Archive exceeds maximum entry count');
    }

    const entries: { name: string; content: Buffer }[] = [];
    let totalBytes = 0;

    for (const file of files) {
      const content = await this.read(file);

      totalBytes += content.byteLength;

      if (totalBytes > ADMIN_FILE_MANAGER_MAX_ARCHIVE_BYTES) {
        throw new PayloadTooLargeException('Archive exceeds maximum size');
      }

      const name = file.virtualPath.slice(prefix.length) || file.storageKey.split('/').pop() || 'file';

      entries.push({ name, content });
    }

    const buffer = await createZip(entries);

    this.logger.log(`Admin file archive created with ${entries.length} entries for path "${path}"`);

    return { buffer, fileName: `${path.split('/').pop() || 'files'}.zip`, contentType: 'application/zip' };
  }

  private async read(file: Pick<ListedFile, 'scope' | 'storageKey'>): Promise<Buffer> {
    await this.logIntegrity(file);

    return await this.fileStorage.readFile(file.scope, file.storageKey);
  }

  /** Never stops a download: the file explorer shows the state of the signature, and the log keeps it. */
  private async logIntegrity({ scope, storageKey }: Pick<ListedFile, 'scope' | 'storageKey'>): Promise<void> {
    const row = await this.registry.findByScopeKey(scope, storageKey);

    if (!row?.signature) {
      if (this.signatures.isEnabled()) this.logger.warn(`Stored file signature pending for ${scope}/${storageKey}`);

      return;
    }

    if (!(await this.signatures.matchesStoredFile(row))) {
      this.logger.error(`Stored file signature verification failed for ${scope}/${storageKey}`);
    }
  }
}
