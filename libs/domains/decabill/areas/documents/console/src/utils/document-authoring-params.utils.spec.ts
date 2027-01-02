import { documentAuthoringListParams } from './document-authoring-params.utils';

describe('documentAuthoringListParams', () => {
  it('sends only what is set', () => {
    expect(documentAuthoringListParams().toString()).toBe('');
    expect(
      documentAuthoringListParams({ limit: 10, offset: 0, search: ' nda ', includeArchived: true }).toString(),
    ).toBe('limit=10&offset=0&search=nda&includeArchived=true');
  });
});
