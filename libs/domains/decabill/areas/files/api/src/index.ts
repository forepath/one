import { areaApi } from '@forepath/shared/shared/util-contributor-contract';

import type { FilesApi } from './files.api';

export const FILES_API = areaApi<FilesApi>('files');
export type { FilesApi } from './files.api';
export * from './constants/file-locations.tokens';
export * from './constants/files.constants';
export * from './types/file-explorer.types';
export * from './types/file-locations.types';
export * from './types/stored-file.types';
