import { extensionPoint } from '@forepath/shared/shared/util-contributor-contract';

import type { DeliverableDocumentKind } from '../types/deliverable-documents.types';
import type { SpoolKind } from '../types/spool-kinds.types';

/**
 * For areas that create files or exports: `contributes: [SPOOL_KINDS(ACCOUNTING_EXPORT_KIND)]`. Without its owner, jobs
 * of a kind cannot be created, and tokens do not see them.
 */
export const SPOOL_KINDS = extensionPoint<SpoolKind>('output', 'spool-kinds');

/** For areas whose documents are sent to customers: `contributes: [DELIVERABLE_DOCUMENTS(OFFER_DELIVERY)]`. */
export const DELIVERABLE_DOCUMENTS = extensionPoint<DeliverableDocumentKind>('output', 'deliverable-documents');
