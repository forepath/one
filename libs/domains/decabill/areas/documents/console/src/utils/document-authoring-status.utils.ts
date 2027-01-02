import type { DocumentAuthoringStatus } from '../types/document-authoring-status.types';

export function documentAuthoringStatus(item: {
  archivedAt: string | null;
  currentVersion: number;
  hasUnpublishedChanges: boolean;
}): DocumentAuthoringStatus {
  if (item.archivedAt) return 'archived';

  if (item.currentVersion === 0) return 'draft';

  return item.hasUnpublishedChanges ? 'changed' : 'published';
}
