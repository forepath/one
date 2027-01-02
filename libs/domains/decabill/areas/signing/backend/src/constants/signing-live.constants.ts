import { SIGNING_AREA } from '@decabill/signing-api';
import { live, liveEntity } from '@forepath/shared/backend/util-live';

import { SigningKeyEntity } from '../entities/signing-key.entity';
import { SigningLiveAccess } from '../guards/signing-live.access';

import { DOCUMENTS_ADMIN_SCOPE } from './signing.constants';

/** New and replaced keys. */
export const SIGNING_LIVE = live(SIGNING_AREA, {
  access: SigningLiveAccess,
  scope: DOCUMENTS_ADMIN_SCOPE,
  entities: [liveEntity(SigningKeyEntity)],
});
