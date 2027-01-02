import { areaApi } from '@forepath/shared/shared/util-contributor-contract';

import type { SigningApi } from './signing.api';

/** On the server, inject it as `SigningApi<Buffer>`. */
export const SIGNING_API = areaApi<SigningApi>('signing');
export type { SigningApi } from './signing.api';
export * from './constants/signing.constants';
export * from './types/document-verification.types';
export * from './types/signing-keys.types';
export * from './types/signing.types';
