import { areaApi } from '@forepath/shared/shared/util-contributor-contract';

import type { OutputApi, PostalProvidersApi } from './output.api';

/** On the server, inject it as `OutputApi<Buffer>`. */
export const OUTPUT_API = areaApi<OutputApi>('output');
/** On the server, inject it as `PostalProvidersApi<PostalProvider>`. */
export const POSTAL_PROVIDERS = areaApi<PostalProvidersApi>('output', 1, 'postal-providers');

export type { OutputApi, PostalProvidersApi } from './output.api';
export * from './constants/document-delivery.constants';
export * from './constants/output-extensions.tokens';
export * from './constants/output-scopes.constants';
export * from './constants/spool-jobs.constants';
export * from './types/deliverable-documents.types';
export * from './types/letters.types';
export * from './types/spool-jobs.types';
export * from './types/spool-kinds.types';
export * from './utils/spool-errors.utils';
export * from './utils/spool-payload.utils';
