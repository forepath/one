import type { DocumentTemplateEntity } from '../entities/document-template.entity';
import type { DocumentEntity } from '../entities/document.entity';

import { DOCUMENT_ENTRY_VERSION, DOCUMENT_TEMPLATE_ENTRY_VERSION } from './document-versions.constants';

describe('versions against overwriting', () => {
  it('change with every saved draft, even if only its parties are new', () => {
    const at = (time: string): string =>
      DOCUMENT_ENTRY_VERSION.of({ status: 'draft', title: 'A', updatedAt: new Date(time) } as DocumentEntity);

    expect(at('2026-12-01T00:00:00.001Z')).not.toBe(at('2026-12-01T00:00:00.002Z'));
    expect(at('2026-12-01T00:00:00.001Z')).toBe(at('2026-12-01T00:00:00.001Z'));
  });

  it('ignore publishing, which does not change the text of a template', () => {
    const template = { name: 'A', draftDefinition: { languages: ['en'] }, currentVersion: 1 } as DocumentTemplateEntity;

    expect(DOCUMENT_TEMPLATE_ENTRY_VERSION.of({ ...template, currentVersion: 2 })).toBe(
      DOCUMENT_TEMPLATE_ENTRY_VERSION.of(template),
    );
    expect(DOCUMENT_TEMPLATE_ENTRY_VERSION.of({ ...template, name: 'B' })).not.toBe(
      DOCUMENT_TEMPLATE_ENTRY_VERSION.of(template),
    );
  });
});
