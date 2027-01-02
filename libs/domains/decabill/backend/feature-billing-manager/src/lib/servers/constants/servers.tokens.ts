import { areaToken } from '@forepath/shared/shared/util-contributor-contract';

import type { ScriptOsImagesApi } from '../types/script-os-images.types';
import type { ServerKeyPinsApi } from '../types/server-key-pins.types';
import type { ServerServiceTypesApi } from '../types/server-service-types.types';

/** What the application answers for the area. */
export const SERVER_KEY_PINS = areaToken<ServerKeyPinsApi>('servers', 'key-pins');
export const SERVER_SERVICE_TYPES = areaToken<ServerServiceTypesApi>('servers', 'service-types');
export const SCRIPT_OS_IMAGES = areaToken<ScriptOsImagesApi>('servers', 'script-os-images');
