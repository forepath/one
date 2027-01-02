import { FileStorageScope } from '@forepath/shared/backend/util-file-storage';
import { Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';

import { StoredFileEntity } from '../entities/stored-file.entity';
import { StoredFilesRepository } from '../repositories/stored-files.repository';
import type { StoredFileScopeRenameSummary } from '../types/stored-file.types';

import { StoredFileSignaturesService } from './stored-file-signatures.service';

/** Scopes that were renamed: entries that still have the old name are moved (and signed again) at the start. */
const RENAMED_SCOPES: readonly { from: string; to: string }[] = [
  // Project time reports became effort reports (work and travel), 2026-12.
  { from: 'customerTimesheets', to: FileStorageScope.customerEffortReports },
];

/** Moves entries of renamed scopes before the application answers requests, because files are found by their scope. */
@Injectable()
export class StoredFileScopeRenameService implements OnApplicationBootstrap {
  private readonly logger = new Logger(StoredFileScopeRenameService.name);

  constructor(
    private readonly storedFiles: StoredFilesRepository,
    private readonly signatures: StoredFileSignaturesService,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    for (const { from, to } of RENAMED_SCOPES) {
      try {
        this.report(from, to, await this.renameScope(from, to));
      } catch (error) {
        this.logger.error(`Stored file scope rename ${from} → ${to} failed: ${(error as Error).message}`);
      }
    }
  }

  /**
   * Moves the registry rows of a renamed scope id to the new id. The scope is part of the signature envelope: a row
   * whose signature verifies against its stored digests is re-signed for the new scope (the digests stay, so a
   * changed file is still detected); a row that does not verify keeps its signature and keeps failing verification;
   * unsigned rows are signed by the backfill. Without a signing secret, signed rows are left in place (they could
   * not be re-signed). Idempotent and safe when several processes run it at the same time.
   */
  async renameScope(from: string, to: string): Promise<StoredFileScopeRenameSummary> {
    const rows = await this.storedFiles.listByScope(from);
    const enabled = this.signatures.isEnabled();
    const summary = { moved: 0, resigned: 0, unverified: 0, skipped: 0 };

    for (const row of rows) {
      if (row.signature && !enabled) {
        summary.skipped += 1;
        continue;
      }

      const verified = this.signatures.hasValidSignature(row);

      try {
        const update = verified ? this.toSignedUpdate(row, to) : { scope: to };

        if (!(await this.storedFiles.changeScope(row.id, from, update))) continue;

        summary.moved += 1;

        if (verified) summary.resigned += 1;
        else if (row.signature) summary.unverified += 1;
      } catch (error) {
        summary.skipped += 1;
        this.logger.warn(
          `Stored file scope rename failed for ${from}/${row.storageKey}: ${error instanceof Error ? error.message : String(error)}`,
        );
      }
    }

    return summary;
  }

  private toSignedUpdate(row: StoredFileEntity, scope: string): Partial<StoredFileEntity> {
    const renamed = Object.assign(new StoredFileEntity(), row, { scope });

    this.signatures.sign(renamed);

    return {
      scope,
      signature: renamed.signature,
      signatureAlg: renamed.signatureAlg,
      signatureVersion: renamed.signatureVersion,
      signatureKid: renamed.signatureKid ?? null,
      signedAt: renamed.signedAt,
    };
  }

  private report(from: string, to: string, summary: StoredFileScopeRenameSummary): void {
    const { moved, resigned, unverified, skipped } = summary;

    if (moved + skipped > 0) {
      this.logger.log(
        `Stored file scope ${from} → ${to}: moved=${moved} resigned=${resigned} unverified=${unverified} skipped=${skipped}`,
      );
    }

    if (unverified > 0) {
      this.logger.warn(`${unverified} stored file(s) of ${from} did not verify and were not re-signed`);
    }

    if (skipped > 0) {
      this.logger.warn(`${skipped} stored file(s) of ${from} kept their scope (no signing secret or a conflict)`);
    }
  }
}
