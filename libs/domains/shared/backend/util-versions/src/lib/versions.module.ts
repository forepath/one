import { Global, Module } from '@nestjs/common';

import { EntryLockService } from './entry-lock.service';
import { VersionCheckService } from './version-check.service';

/** Once per application. */
@Global()
@Module({
  providers: [EntryLockService, VersionCheckService],
  exports: [VersionCheckService],
})
export class VersionsModule {}
