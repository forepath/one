import { DocumentsIndexRepository } from './documents-index.repository';

describe('DocumentsIndexRepository', () => {
  it('fills the index with documents, templates and building blocks', () => {
    const sources = new DocumentsIndexRepository({} as never).listSources();

    expect(sources.map(({ kind }) => kind.entityType)).toEqual([
      'documents',
      'document-templates',
      'document-building-blocks',
    ]);
  });
});
