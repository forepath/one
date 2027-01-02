import { documentAuthoringStatus } from '../utils/document-authoring-status.utils';
import { documentRequestErrorMessage } from '../utils/request-errors.utils';

import { documentAuthoringState, documentLanguagesLabel, documentVersionLabel } from './document-authoring.labels';

const item = { archivedAt: null, currentVersion: 2, hasUnpublishedChanges: false };

describe('document-authoring.util', () => {
  it('tells the state of a template or building block', () => {
    expect(documentAuthoringStatus({ ...item, archivedAt: '2026-12-01' })).toBe('archived');
    expect(documentAuthoringStatus({ ...item, currentVersion: 0 })).toBe('draft');
    expect(documentAuthoringStatus({ ...item, hasUnpublishedChanges: true })).toBe('changed');
    expect(documentAuthoringStatus(item)).toBe('published');
  });

  it('names every state', () => {
    expect(
      [
        { ...item, archivedAt: 'x' },
        { ...item, currentVersion: 0 },
        { ...item, hasUnpublishedChanges: true },
        item,
      ].map((entry) => documentAuthoringState(entry).label),
    ).toEqual(['Archived', 'Not published yet', 'Unpublished changes', 'Published']);
  });

  it('labels languages and versions', () => {
    expect(documentLanguagesLabel(['en', 'de'])).toBe('English, German');
    expect(documentLanguagesLabel(null)).toBe('');
    expect([documentVersionLabel(3), documentVersionLabel(0)]).toEqual(['v3', '-']);
  });

  it('prefers the message of the server', () => {
    expect(documentRequestErrorMessage({ error: { message: ['a', 'b'] } }, 'Failed')).toBe('a, b');
    expect(documentRequestErrorMessage({ error: { message: 'Locked' } }, 'Failed')).toBe('Locked');
    expect(documentRequestErrorMessage({ error: 'text' }, 'Failed')).toBe('Failed');
    expect(documentRequestErrorMessage(null, 'Failed')).toBe('Failed');
  });
});
