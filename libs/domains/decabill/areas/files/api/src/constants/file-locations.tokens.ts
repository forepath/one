import { areaToken } from '@forepath/shared/shared/util-contributor-contract';

import type { FileLocationsApi } from '../types/file-locations.types';

/** The application answers with the files of all areas that do not rely on the register alone. */
export const FILE_LOCATIONS = areaToken<FileLocationsApi>('files', 'file-locations');
