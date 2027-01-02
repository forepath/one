import type { DocumentDefinition } from '@decabill/documents-api';

import type { CollectedDocumentField } from '../utils/document-definition.utils';

/** Result of the send checks of a draft. */
export interface DocumentSendPreparation {
  problems: string[];
  /** Frozen definition: building block versions resolved, variables substituted (set when there are no problems). */
  frozen?: DocumentDefinition;
  fields: CollectedDocumentField[];
  /** Building block references with the latest published version (null = not published). */
  buildingBlocks: Array<{ blockId: string; buildingBlockId: string; version: number | null }>;
}
