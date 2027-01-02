import { BadRequestException } from '@nestjs/common';

import { normalizeBuildingBlockDraft, normalizeTemplateDraft } from './document-template-drafts.utils';

describe('document draft normalization', () => {
  it('keeps known keys and strings of the declared languages only', () => {
    expect(
      normalizeBuildingBlockDraft({
        languages: ['en', 'en', 'de'],
        title: { en: 'T', de: 'T2', fr: 'ignored' },
        markdown: { en: 'x' },
        roles: [{ key: 'a', label: { en: 'A' }, extra: 1 }],
        extra: true,
      }),
    ).toEqual({
      languages: ['en', 'de'],
      title: { en: 'T', de: 'T2' },
      markdown: { en: 'x' },
      roles: [{ key: 'a', label: { en: 'A' } }],
    });
  });

  it('rejects unknown languages, wrong types and oversized drafts', () => {
    expect(() => normalizeBuildingBlockDraft({ languages: ['fr'] })).toThrow(BadRequestException);
    expect(() => normalizeBuildingBlockDraft({ languages: ['en'], markdown: { en: 5 } })).toThrow(BadRequestException);
    expect(() => normalizeBuildingBlockDraft(null)).toThrow(BadRequestException);
    expect(() =>
      normalizeTemplateDraft({
        languages: ['en'],
        blocks: [{ id: 'a', type: 'text', markdown: { en: 'x'.repeat(600_000) } }],
      }),
    ).toThrow(BadRequestException);
    expect(() => normalizeTemplateDraft({ languages: ['en'], blocks: ['x'] })).toThrow(BadRequestException);
  });

  it('normalizes template drafts', () => {
    expect(normalizeTemplateDraft({ languages: ['de'], title: { de: 'Vertrag' } })).toEqual({
      languages: ['de'],
      title: { de: 'Vertrag' },
      roles: [],
      blocks: [],
    });
  });
});
