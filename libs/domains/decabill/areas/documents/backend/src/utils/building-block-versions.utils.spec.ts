import type { BuildingBlockContent } from '@decabill/documents-api';

import { resolveVersionMarkdown } from './building-block-versions.utils';

const validContent: BuildingBlockContent = {
  languages: ['en', 'de'],
  title: { en: 'Liability', de: 'Haftung' },
  markdown: {
    en: 'Liability is limited. Confirmed: [[initials:a:ok]] {{customer.company}}',
    de: 'Die Haftung ist begrenzt. Bestätigt: [[initials:a:ok]] {{customer.company}}',
  },
  roles: [{ key: 'a', label: { en: 'Party', de: 'Partei' } }],
};

describe('resolveVersionMarkdown', () => {
  it('returns null for a language the version lacks', () => {
    expect(
      resolveVersionMarkdown(
        { id: 'v', version: 1, content: { ...validContent, languages: ['en'], markdown: { en: 'x' } } },
        'de',
        {},
        'b',
      ),
    ).toBeNull();
  });
});
