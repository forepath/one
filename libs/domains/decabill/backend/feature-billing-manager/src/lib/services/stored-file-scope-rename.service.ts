import { FileStorageScope } from '@forepath/shared/backend/util-file-storage';
import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';

import { StoredFileRegistryService } from './stored-file-registry.service';

/** Registry scope ids that were renamed: rows still carrying the old id are moved (and re-signed) at startup. */
export const RENAMED_STORED_FILE_SCOPES: ReadonlyArray<{ from: string; to: string }> = [
  // Project time reports became effort reports (work and travel), 2026-12.
  { from: 'customerTimesheets', to: FileStorageScope.customerEffortReports },
];

/**
 * Moves stored-file registry rows of renamed scope ids before the application serves requests or processes jobs
 * (the stored files are looked up by scope and key).
 */
@Injectable()
export class StoredFileScopeRenameService implements OnApplicationBootstrap {
  private readonly logger = new Logger(StoredFileScopeRenameService.name);

  constructor(private readonly registry: StoredFileRegistryService) {}

  async onApplicationBootstrap(): Promise<void> {
    for (const { from, to } of RENAMED_STORED_FILE_SCOPES) {
      try {
        const summary = await this.registry.renameScope(from, to);

        if (summary.moved + summary.skipped > 0) {
          this.logger.log(
            `Stored file scope ${from} → ${to}: moved=${summary.moved} resigned=${summary.resigned} unverified=${summary.unverified} skipped=${summary.skipped}`,
          );
        }

        if (summary.unverified > 0) {
          this.logger.warn(`${summary.unverified} stored file(s) of ${from} did not verify and were not re-signed`);
        }

        if (summary.skipped > 0) {
          this.logger.warn(
            `${summary.skipped} stored file(s) of ${from} kept their scope (no signing secret or a conflict)`,
          );
        }
      } catch (error) {
        this.logger.error(`Stored file scope rename ${from} → ${to} failed: ${(error as Error).message}`);
      }
    }
  }
}
