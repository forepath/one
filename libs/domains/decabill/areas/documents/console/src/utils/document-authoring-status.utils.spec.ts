import { documentAuthoringStatus } from './document-authoring-status.utils';

describe('documentAuthoringStatus', () => {
  it.each([
    [{ archivedAt: 'now', currentVersion: 1, hasUnpublishedChanges: true }, 'archived'],
    [{ archivedAt: null, currentVersion: 0, hasUnpublishedChanges: true }, 'draft'],
    [{ archivedAt: null, currentVersion: 1, hasUnpublishedChanges: true }, 'changed'],
    [{ archivedAt: null, currentVersion: 1, hasUnpublishedChanges: false }, 'published'],
  ])('reads %j as %s', (item, status) => {
    expect(documentAuthoringStatus(item)).toBe(status);
  });
});
