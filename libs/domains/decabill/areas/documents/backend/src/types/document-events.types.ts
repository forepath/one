import type { DocumentEventType } from '@decabill/documents-api';

export interface DocumentEventInput {
  documentId: string;
  type: DocumentEventType;
  partyId?: string | null;
  actorUserId?: string | null;
  ipAddress?: string | null;
  userAgent?: string | null;
  details?: Record<string, unknown> | null;
}
