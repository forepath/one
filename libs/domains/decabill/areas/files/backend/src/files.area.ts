import { FILES_ADMIN_SCOPE, FILES_API } from '@decabill/files-api';
import { CAPABILITIES } from '@decabill/platform-api';
import { defineDecabillArea } from '@forepath/decabill/backend/util-contributor-host';
import { provideApi } from '@forepath/shared/backend/util-contributors';

import { FILES_LIVE } from './constants/files-live.constants';
import { FILES_SETTINGS } from './constants/files.settings';
import { AdminFileManagerController } from './controllers/admin-file-manager.controller';
import { StoredFileEntity } from './entities/stored-file.entity';
import { FILES_EVENTS } from './events/files.events';
import { storedFilesBackfillJob } from './jobs/stored-files-backfill.job';
import { StoredFilesRepository } from './repositories/stored-files.repository';
import { FileAuthenticityService } from './services/file-authenticity.service';
import { FileDownloadService } from './services/file-download.service';
import { FileListingService } from './services/file-listing.service';
import { FileViewService } from './services/file-view.service';
import { FilesApiService } from './services/files-api.service';
import { FilesCapabilitiesService } from './services/files-capabilities.service';
import { StoredFileRegistryService } from './services/stored-file-registry.service';
import { StoredFileScopeRenameService } from './services/stored-file-scope-rename.service';
import { StoredFileSignaturesService } from './services/stored-file-signatures.service';
import { StoredFileSigningConfigService } from './services/stored-file-signing-config.service';
import { StoredFilesBackfillService } from './services/stored-files-backfill.service';

export default defineDecabillArea({
  key: 'files',
  provides: [provideApi(FILES_API, FilesApiService)],
  settings: FILES_SETTINGS,
  scopes: [FILES_ADMIN_SCOPE],
  events: FILES_EVENTS,
  entities: [StoredFileEntity],
  queueJobs: [storedFilesBackfillJob],
  live: [FILES_LIVE],
  contributes: [CAPABILITIES(FilesCapabilitiesService)],
  controllers: [AdminFileManagerController],
  providers: [
    StoredFilesRepository,
    StoredFileSigningConfigService,
    StoredFileSignaturesService,
    StoredFileRegistryService,
    StoredFileScopeRenameService,
    StoredFilesBackfillService,
    FileViewService,
    FileListingService,
    FileDownloadService,
    FileAuthenticityService,
  ],
});
