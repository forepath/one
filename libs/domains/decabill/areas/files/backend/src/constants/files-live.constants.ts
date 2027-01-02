import { FILES_ADMIN_SCOPE, FILES_AREA } from '@decabill/files-api';
import { live, liveEntity } from '@forepath/shared/backend/util-live';

import { StoredFileEntity } from '../entities/stored-file.entity';
import { FilesLiveAccess } from '../guards/files-live.access';

/** Every new or changed entry of the register. The file explorer then loads the open folders again. */
export const FILES_LIVE = live(FILES_AREA, {
  access: FilesLiveAccess,
  scope: FILES_ADMIN_SCOPE,
  entities: [liveEntity(StoredFileEntity)],
});
