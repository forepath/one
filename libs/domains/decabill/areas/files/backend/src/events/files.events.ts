import { FILES_ADMIN_SCOPE } from '@decabill/files-api';
import { event } from '@forepath/shared/backend/util-contributors';

import { FileCreatedPayload } from '../dto/files-events.dto';

export const FILE_CREATED_EVENT = 'file.created';

export const FILES_EVENTS = [
  event(FILE_CREATED_EVENT, { payload: FileCreatedPayload, scope: FILES_ADMIN_SCOPE, webhook: true }),
];
