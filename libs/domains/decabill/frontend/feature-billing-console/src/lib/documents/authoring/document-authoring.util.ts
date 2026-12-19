import type { DocumentLanguage } from '@forepath/decabill/frontend/data-access-billing-console';
import type { FpcTableState } from '@forepath/shared/frontend/ui-components';

import { documentLanguageLabel } from '../editor/document-editor.model';

/** The authoring state of a template or building block (list state column, editor badges). */
export type DocumentAuthoringStatus = 'archived' | 'draft' | 'changed' | 'published';

export function documentAuthoringStatus(item: {
  archivedAt: string | null;
  currentVersion: number;
  hasUnpublishedChanges: boolean;
}): DocumentAuthoringStatus {
  if (item.archivedAt) return 'archived';

  if (item.currentVersion === 0) return 'draft';

  return item.hasUnpublishedChanges ? 'changed' : 'published';
}

export function documentAuthoringStatusLabel(status: DocumentAuthoringStatus): string {
  switch (status) {
    case 'archived':
      return $localize`:@@featureDocumentsAuthoring-statusArchived:Archived`;
    case 'draft':
      return $localize`:@@featureDocumentsAuthoring-statusDraft:Not published yet`;
    case 'changed':
      return $localize`:@@featureDocumentsAuthoring-statusChanged:Unpublished changes`;
    case 'published':
      return $localize`:@@featureDocumentsAuthoring-statusPublished:Published`;
  }
}

export function documentAuthoringState(item: {
  archivedAt: string | null;
  currentVersion: number;
  hasUnpublishedChanges: boolean;
}): FpcTableState {
  const status = documentAuthoringStatus(item);
  const label = documentAuthoringStatusLabel(status);

  switch (status) {
    case 'archived':
      return { label, tone: 'neutral', icon: 'archive' };
    case 'draft':
      return { label, tone: 'info', icon: 'pencil-square' };
    case 'changed':
      return { label, tone: 'warning', icon: 'pencil' };
    case 'published':
      return { label, tone: 'success', icon: 'check-circle-fill' };
  }
}

/** "English, German" */
export function documentLanguagesLabel(languages: readonly DocumentLanguage[] | null | undefined): string {
  return (languages ?? []).map((language) => documentLanguageLabel(language)).join(', ');
}

/** `v3` (or a dash before the first publish). */
export function documentVersionLabel(version: number): string {
  return version > 0 ? `v${version}` : '-';
}

/** Saves a downloaded file. */
export function saveDocumentBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');

  anchor.href = url;
  anchor.download = fileName;
  anchor.click();
  URL.revokeObjectURL(url);
}

/** Message of a failed request (server message when there is one). */
export function documentRequestErrorMessage(error: unknown, fallback: string): string {
  const body = (error as { error?: { message?: unknown } } | null)?.error;
  const message = body && typeof body === 'object' ? body.message : null;

  if (Array.isArray(message)) return message.join(', ');

  return typeof message === 'string' && message ? message : fallback;
}
