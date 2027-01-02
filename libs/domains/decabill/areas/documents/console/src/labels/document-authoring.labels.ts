import type { DocumentLanguage } from '@decabill/documents-api';
import type { FpcTableState } from '@forepath/shared/frontend/ui-components';

import { DocumentAuthoringStatus } from '../types/document-authoring-status.types';
import { documentAuthoringStatus } from '../utils/document-authoring-status.utils';

import { documentLanguageLabel } from './document-editor.labels';

export function documentAuthoringStatusLabel(status: DocumentAuthoringStatus): string {
  switch (status) {
    case 'archived':
      return $localize`:@@documents-authoring-statusArchived:Archived`;
    case 'draft':
      return $localize`:@@documents-authoring-statusDraft:Not published yet`;
    case 'changed':
      return $localize`:@@documents-authoring-statusChanged:Unpublished changes`;
    case 'published':
      return $localize`:@@documents-authoring-statusPublished:Published`;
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
