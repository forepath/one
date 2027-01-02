import type { DocumentTemplateVersionEntity } from '../entities/document-template-version.entity';
import type { DocumentTemplateEntity } from '../entities/document-template.entity';

import { mapTemplateListItem, mapTemplateVersion, templateArtifactKeys } from './template-responses.utils';

const template = {
  id: 't1',
  number: 'TPL-000001',
  name: 'NDA',
  draftDefinition: { languages: ['en', 'de'] },
  currentVersion: 3,
  hasUnpublishedChanges: true,
  createdAt: new Date('2026-12-01T00:00:00Z'),
} as unknown as DocumentTemplateEntity;

describe('template-responses.utils', () => {
  it('keeps the place of the files of a version', () => {
    expect(templateArtifactKeys('default', 'TPL-000001', 3, 'de')).toEqual({
      pdf: 'default/TPL-000001/v3/TPL-000001-v3-de.pdf',
      json: 'default/TPL-000001/v3/TPL-000001-v3-de.json',
    });
  });

  it('tells the languages of the draft from the published ones', () => {
    const current = { definition: { languages: ['en'] } } as DocumentTemplateVersionEntity;

    expect(mapTemplateListItem(template, current)).toMatchObject({
      languages: ['en', 'de'],
      publishedLanguages: ['en'],
      currentVersion: 3,
      currentVersionId: null,
      createdAt: '2026-12-01T00:00:00.000Z',
      archivedAt: null,
    });
    expect(mapTemplateListItem(template).publishedLanguages).toEqual([]);
  });

  it('lists the files per language', () => {
    const version = {
      id: 'v3',
      templateId: 't1',
      version: 3,
      artifacts: {
        en: { pdfDocumentId: 'a', pdfStoredFileId: 'b', jsonDocumentId: 'c', jsonStoredFileId: 'd' },
        de: null,
      },
    } as unknown as DocumentTemplateVersionEntity;

    expect(mapTemplateVersion(version, template)).toMatchObject({
      number: 'TPL-000001',
      languages: [],
      buildingBlockVersions: {},
      artifacts: [
        {
          language: 'en',
          specimenDocumentId: 'a',
          specimenStoredFileId: 'b',
          definitionDocumentId: 'c',
          definitionStoredFileId: 'd',
        },
      ],
    });
  });
});
